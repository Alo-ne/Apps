import { API_ROOT } from "../lib/config"
import { getAccessToken } from './user';


export type DomainNotice = {
  domain: string;
  removeAfter: string | null;
  aliases: string[];
};

export async function getDomainNotices(): Promise<{ notices?: DomainNotice[]; error?: string }> {
    const accessToken = getAccessToken();
    const resp = await fetch(`${API_ROOT}/email/domain-notices`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });
    return resp.json();
}

export async function getFlaggedDomains(): Promise<{ domains?: string[]; error?: string }> {
    const accessToken = getAccessToken();
    const resp = await fetch(`${API_ROOT}/email/flagged-domains`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });
    return resp.json();
}

export async function hasEmailAccount(): Promise<any> {
    const accessToken = getAccessToken();

    const resp = await fetch(`${API_ROOT}/email/`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    })
    return resp.json()
  }

// A failed lookup counts as free, the server has the last word
export async function isEmailAvailable(username: string): Promise<boolean> {
    try {
      const resp = await fetch(`${API_ROOT}/email/check/${username}`, {
        headers: { Authorization: `Bearer ${getAccessToken()}` },
      });
      const { available } = await resp.json();
      return available !== false;
    } catch {
      return true;
    }
}

export async function registerEmailUser(username: string, password: string): Promise<any> {
    const accessToken = getAccessToken();

    const resp = await fetch(`${API_ROOT}/email/`, {
        method: "POST",
        headers: {
        Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
            username,
            password,
        }),
    });
    return resp.json();
}

export async function getAliases(): Promise<any> {
    const accessToken = getAccessToken();
    const resp = await fetch(`${API_ROOT}/email/aliases`, {
        method: "GET",
        headers: {
        Authorization: `Bearer ${accessToken}`,
        },
    });
    return resp.json();
}

export async function addAlias(alias: string): Promise<any> {
    const accessToken = getAccessToken();
    const resp = await fetch(`${API_ROOT}/email/alias/${alias}`, {
        method: "POST",
        headers: {
        Authorization: `Bearer ${accessToken}`,
        },
    });

    return resp.json();
}

export async function removeAlias(alias: string, totpCode: string): Promise<any> {
    const accessToken = getAccessToken();
    const resp = await fetch(`${API_ROOT}/email/alias/${alias}`, {
        method: "DELETE",
        headers: {
        Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
            totpCode,
        }),
    });
    return resp.json();
}

export async function resetEmailPass(oldPassword: string, password: string, totpCode: string): Promise<{ message?: string; error?: string }> {
    const accessToken = getAccessToken();
    const resp = await fetch(`${API_ROOT}/email/change-password`, {
        method: "POST",
        headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        },
        body: JSON.stringify({
            oldPassword,
            password,
            totpCode,
        }),
    });

    return resp.json();
}

export async function getEmailEncryption(): Promise<{ enabled?: boolean; error?: string }> {
    const accessToken = getAccessToken();
    const resp = await fetch(`${API_ROOT}/email/encryption`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });
    return resp.json();
}

// password is their mail password and there's no going back
export async function enableEmailEncryption(password: string): Promise<{ enabled?: boolean; error?: string }> {
    const accessToken = getAccessToken();
    const resp = await fetch(`${API_ROOT}/email/encryption`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ password }),
    });
    return resp.json();
}