import { API_ROOT } from './config';
import {
    confirmationProof, createAccountKeys, derivePasswordKeys, hkdf, signLogin, unwrapSeed, type LoginChallenge,
} from './accountKeys';
import { decode, decrypt, encode, encrypt, fromBase64, importItemKey, toBase64 } from './crypto';
import { syncKeySettings } from './keySettings';
import { track } from './loadProgress';
import { loadPasswordKeys } from './passwordCopy';
import { getPasswordKeys } from './passwords';
import { sealRequest } from './sealPassword';
import { forgetTwoFactorProof, isCodeNeeded, saveTwoFactorProof, type TwoFactorService } from './twoFactor';
import { IS_APP, openUserKeys, saveUserKeys, type UserKeys } from './userKeys';
import { IS_HOME_SCREEN } from './userKeys'; // TODO remove once applestore added

let accessToken: string | null = null;

let refreshFunction: ((force?: boolean) => Promise<void>) | null = null;

let isRefreshing = false;
let refreshPromise: Promise<void> | null = null;

// Must match the server
const ACCESS_TOKEN_TTL_S = 300;
let clockSkewMs = 0;

function tokenExp(token: string): number | null {
    try {
        const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
        return typeof payload.exp === 'number' ? payload.exp : null;
    } catch {
        return null;
    }
}

export function setAccessToken(token: string | null) {
    accessToken = token;
    // Just issued so this is about the server's time
    const exp = token ? tokenExp(token) : null;
    if (exp) clockSkewMs = (exp - ACCESS_TOKEN_TTL_S) * 1000 - Date.now();
}

export function getAccessToken(): string | null {
    return accessToken;
}

// some pc clocks live in another decade
export function serverNow(): number {
    return Date.now() + clockSkewMs;
}

export function msUntilExpiry(token: string): number {
    const exp = tokenExp(token);
    return exp ? exp * 1000 - serverNow() : 0;
}

export function setRefreshFunction(fn: (force?: boolean) => Promise<void>) {
    refreshFunction = fn;
}

function isTokenExpired(token: string): boolean {
    return msUntilExpiry(token) < 30000;
}

export function tokenUser(token = accessToken): { id: string; username: string } | null {
    try {
        const payload = JSON.parse(atob(token!.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
        return { id: String(payload.id), username: String(payload.username) };
    } catch {
        return null;
    }
}

async function getLoginChallenge(username: string, fetcher: typeof fetch = fetch): Promise<LoginChallenge> {
    const resp = await fetcher(`${API_ROOT}/sign-in/challenge`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username }),
    });
    return resp.json();
}

async function provePassword(username: string, password: string, fetcher?: typeof fetch): Promise<string | null> {
    const { legacy, salt, nonce, error } = await getLoginChallenge(username, fetcher);
    if (legacy) return null;
    if (!salt || !nonce) throw new Error(error || 'Could not check your password, try again');
    return confirmationProof(username, nonce, await derivePasswordKeys(password, fromBase64(salt)));
}

async function replacePasswordWithProof(init: RequestInit | undefined, fetcher: typeof fetch): Promise<RequestInit | undefined> {
    const user = tokenUser();
    if (!user || typeof init?.body !== 'string' || !init.body.includes('"currentPassword"')) return init;

    const body = JSON.parse(init.body);
    if (typeof body.currentPassword !== 'string' || !body.currentPassword) return init;
    const proof = await provePassword(user.username, body.currentPassword, fetcher);
    return proof ? { ...init, body: JSON.stringify({ ...body, currentPassword: proof }) } : init;
}

export async function proveAccountPassword(password: string): Promise<string> {
    const user = tokenUser();
    if (!user) throw new Error('Your session expired, log in again');
    const proof = await provePassword(user.username, password);
    if (!proof) throw new Error('Log out and in again first, your account still uses the old login');
    return proof;
}

const SESSION_KEY = 'session_key';
const SESSION_INFO = 'alo.ne session v1';
const BROWSERS = { Edg: 'Edge', OPR: 'Opera', Firefox: 'Firefox', FxiOS: 'Firefox', Chrome: 'Chrome', CriOS: 'Chrome', Safari: 'Safari' };
const SYSTEMS = ['iPhone', 'iPad', 'Android', 'Windows', 'Mac', 'Linux'];

// Stays when Passwords locks, it only opens the session list
const saveSessionKey = async (seed: Uint8Array<ArrayBuffer>) => localStorage.setItem(SESSION_KEY, toBase64(await hkdf(seed, SESSION_INFO)));

const loadSessionKey = async () => importItemKey(fromBase64(localStorage.getItem(SESSION_KEY) ?? ''));

// The server can't read this
async function sealSession(): Promise<string> {
    const browser = IS_APP ? 'App' : Object.entries(BROWSERS).find(([key]) => navigator.userAgent.includes(key))?.[1] ?? 'Browser';
    const system = SYSTEMS.find((name) => navigator.userAgent.includes(name)) ?? 'unknown system';
    const details = encode([`${browser} on ${system}`, new Date(serverNow())], 64);
    return toBase64(await encrypt(await loadSessionKey(), details, SESSION_INFO));
}

// Logging in still works if this fails
async function rememberUserKeys(token: string, wrapKey: CryptoKey) {
    try {
        const user = tokenUser(token);
        const { wrappedSeed, settings } = await getPasswordKeys(token);
        if (!user) return;
        const seed = await unwrapSeed(wrapKey, wrappedSeed);
        const keys = await openUserKeys(seed, user.id);
        await syncKeySettings(keys, settings, token);
        await saveUserKeys(keys);
        await saveSessionKey(seed);
    } catch (error) {
        console.error('Could not unlock Passwords:', error);
    }
}

async function openSeed(password: string) {
    const user = tokenUser();
    if (!user) throw new Error('Your session expired, log in again');
    const { value: { salt, wrappedSeed, settings } } = await loadPasswordKeys(user.id);
    const { wrapKey } = await derivePasswordKeys(password, fromBase64(salt));
    const seed = await unwrapSeed(wrapKey, wrappedSeed).catch(() => { throw new Error('Incorrect password'); });
    return { userId: user.id, seed, settings };
}

export async function checkPassword(password: string): Promise<void> {
    const user = tokenUser();
    // Accounts on the old login can have no keys, the server checks those
    if (user && (await getLoginChallenge(user.username)).legacy) return;
    await openSeed(password);
}

export async function unlockPasswords(password: string): Promise<UserKeys> {
    const { userId, seed, settings } = await openSeed(password);
    const keys = await openUserKeys(seed, userId);
    await syncKeySettings(keys, settings);
    await saveUserKeys(keys);
    await saveSessionKey(seed);
    return keys;
}

// Tries once more with a fresh token after a 401
let authRetryInstalled = false;
export function installAuthRetry() {
    const apiRoot = API_ROOT;
    if (authRetryInstalled || typeof window === 'undefined' || !apiRoot) return;
    authRetryInstalled = true;
    const nativeFetch = window.fetch.bind(window);

    window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input instanceof Request ? input.url : input.toString();
        const answer = send(url, input, init);
        return url.startsWith(apiRoot) && !url.includes('/refresh-token') ? track(answer) : answer;
    };

    const send = async (url: string, input: RequestInfo | URL, init?: RequestInit) => {
        const plain = init;
        const seal = async () => url.startsWith(apiRoot) ? sealRequest(await replacePasswordWithProof(plain, nativeFetch), nativeFetch) : plain;
        init = await seal();

        let res = await nativeFetch(input, init);
        if (res.status === 400 && init !== plain && (await res.clone().text()).includes('Password encryption expired')) {
            init = await seal();
            res = await nativeFetch(input, init);
        }
        if (res.status !== 401 || !refreshFunction || input instanceof Request) return res;

        if (!url.startsWith(apiRoot) || url.includes('/refresh-token')) return res;

        // Streams can't be sent twice
        if (init?.body instanceof ReadableStream) return res;

        const headers = new Headers(init?.headers);
        const sent = headers.get('Authorization');
        if (!sent?.startsWith('Bearer ')) return res;

        if (sent === `Bearer ${accessToken}`) await refreshFunction(true);
        if (!accessToken || sent === `Bearer ${accessToken}`) return res;

        headers.set('Authorization', `Bearer ${accessToken}`);
        return nativeFetch(input, { ...(await seal()), headers });
    };
}

async function ensureValidToken() {
    if (!accessToken) {
        if (refreshFunction && !isRefreshing) {
            if (refreshPromise) {
                await refreshPromise;
                return;
            }
            
            isRefreshing = true;
            refreshPromise = refreshFunction().finally(() => {
                isRefreshing = false;
                refreshPromise = null;
            });
            await refreshPromise;
        }
        return;
    }

    if (isTokenExpired(accessToken)) {
        if (refreshFunction && !isRefreshing) {
            if (refreshPromise) {
                await refreshPromise;
                return;
            }
            
            isRefreshing = true;
            refreshPromise = refreshFunction().finally(() => {
                isRefreshing = false;
                refreshPromise = null;
            });
            await refreshPromise;
        }
    }
}

export async function verifyInviteCode(code: string): Promise<{ valid: boolean; error?: string }> {
    const resp = await fetch(`${API_ROOT}/verify-invite/${code}`);
    return resp.json();
}

export async function registerUser(username: string, password: string, inviteCode: string, referral?: string): Promise<any> {
    const { keys, wrapKey } = await createAccountKeys(password);
    const body: any = { username, keys, inviteCode };
    if (referral) body.referral = referral;
    const resp = await fetch(API_ROOT + "/sign-up", {
        method: "POST",
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
    });
    const data = await resp.json();
    if (data.accessToken) await rememberUserKeys(data.accessToken, wrapKey);
    return data;
}

export async function loginUser(username: string, password: string, totpCode?: string): Promise<any> {
    const challenge = await getLoginChallenge(username);
    if (challenge.error) return challenge;

    let wrapKey: CryptoKey;
    let credentials: object;
    if (challenge.legacy) {
        // One last time with the password then the server swaps it for these keys
        const created = await createAccountKeys(password);
        wrapKey = created.wrapKey;
        credentials = { password, keys: created.keys };
    } else {
        const keys = await derivePasswordKeys(password, fromBase64(challenge.salt!));
        wrapKey = keys.wrapKey;
        credentials = { nonce: challenge.nonce, signature: await signLogin(username, challenge.nonce!, keys) };
    }

    const response = await fetch(`${API_ROOT}/sign-in${IS_HOME_SCREEN ? '?app=1' : ''}`, { // TODO remove once applestore added, only /sign-in stays
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({ username, totpCode, ...credentials }),
    });
    const data = await response.json();
    if (data.accessToken) await rememberUserKeys(data.accessToken, wrapKey);
    if (data.twoFactorToken) saveTwoFactorProof(data.twoFactorToken);
    else if (data.accessToken) forgetTwoFactorProof();
    return data;
}

export async function changePassword(currentPassword: string, newPassword: string, totpCode: string | undefined): Promise<any> {
    await ensureValidToken();

    const user = tokenUser();
    if (!accessToken || !user) {
        throw new Error('No access token available');
    }

    let seed: Uint8Array<ArrayBuffer> | undefined;
    const challenge = await getLoginChallenge(user.username);
    if (challenge.error) return challenge;
    if (!challenge.legacy) {
        const { salt, wrappedSeed } = await getPasswordKeys();
        const { wrapKey } = await derivePasswordKeys(currentPassword, fromBase64(salt));
        try {
            seed = await unwrapSeed(wrapKey, wrappedSeed);
        } catch {
            return { error: 'The current password entered is incorrect' };
        }
    }
    const { keys } = await createAccountKeys(newPassword, seed);

    const response = await fetch(`${API_ROOT}/change-password`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ currentPassword, totpCode, keys }),
    });
    return response.json();
}

export async function refreshToken(): Promise<any> {
    const response = await fetch(`${API_ROOT}/refresh-token`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({ details: await sealSession().catch(() => null) }),
    });
    return response.json();
}

export async function logoutUser(): Promise<void> {
    await fetch(`${API_ROOT}/logout`, {
        method: 'POST',
        credentials: 'include',
    });
}

export async function has2faEnabled(): Promise<any> {
    await ensureValidToken();

    if (!accessToken) {
        throw new Error('No access token available');
    }
    const response = await fetch(`${API_ROOT}/2fa`, {
        method: 'GET',
        headers: {
            'Authorization': `Bearer ${accessToken}`,
        },
    });
    return response.json();
}

async function request<T>(method: 'GET' | 'POST' | 'PUT' | 'DELETE', path: string, body?: object): Promise<T> {
    await ensureValidToken();

    const response = await fetch(API_ROOT + path, {
        method,
        credentials: 'include',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${accessToken}`,
        },
        body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Something went wrong, try again');
    return data;
}

export async function verifyTwoFactor(totpCode: string): Promise<void> {
    const { token } = await request<{ token: string }>('POST', '/2fa/verify', { totpCode });
    saveTwoFactorProof(token);
}

export const setTwoFactorServices = (services: number, currentPassword: string, totpCode: string): Promise<void> =>
    request('PUT', '/2fa/services', { services, currentPassword, totpCode });

export const isTwoFactorNeeded = async (service: TwoFactorService): Promise<boolean> =>
    isCodeNeeded((await getPasswordKeys()).twoFactorServices, service);

type Session = { id: string; service: string; isApp: boolean; details: string };

export async function getSessions() {
    const { sessions, current } = await request<{ sessions: Session[]; current: string }>('GET', '/sessions');
    const opened = await Promise.all(sessions.map(async ({ details, ...session }) => {
        const [name, lastUsed] = await loadSessionKey()
            .then((key) => decrypt(key, fromBase64(details), SESSION_INFO))
            .then(decode<string[]>)
            .catch(() => []);
        // Same limits as the server
        const expired = serverNow() - Date.parse(lastUsed) > (session.isApp ? 365 : 30) * 86_400_000;
        return { ...session, name, lastUsed, expired };
    }));
    return { current, sessions: opened.sort((a, b) => (b.lastUsed ?? '').localeCompare(a.lastUsed ?? '')) };
}

export const endSessions = (ids: string[], currentPassword: string, totpCode: string) =>
    request<object>('DELETE', '/sessions', { ids, currentPassword, totpCode });

export async function enable2FA(currentPassword: string, totpCode: string | null): Promise<any> {
    await ensureValidToken();

    if (!accessToken) {
        throw new Error('No access token available');
    }
    const response = await fetch(`${API_ROOT}/2fa`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ currentPassword, totpCode }),
    });
    return response.json();
}

export async function disable2FA(currentPassword: string, totpCode: string): Promise<any> {
    await ensureValidToken();

    if (!accessToken) {
        throw new Error('No access token available');
    }
    const response = await fetch(`${API_ROOT}/2fa`, {
        method: 'DELETE',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ currentPassword, totpCode }),
    });
    return response.json();
}

export async function getRecoveryCodes(currentPassword: string, totpCode: string): Promise<any> {
    await ensureValidToken();

    if (!accessToken) {
        throw new Error('No access token available');
    }
    const response = await fetch(`${API_ROOT}/recovery-codes`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ currentPassword, totpCode }),
    });
    return response.json();
}

export async function completeWelcomeIntro(): Promise<any> {
    const token = accessToken;
    const response = await fetch(`${API_ROOT}/welcome-intro/complete`, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${token}`,
        },
    });
    return response.json();
}