import React, { createContext, useContext, useReducer, useEffect, useRef } from 'react';
import { jwtDecode } from 'jwt-decode';
import { folderKeys } from '../lib/keyStorage';
import { clearVault, dropIdleKeys } from '../lib/userKeys';
import { loginUser, refreshToken as refreshTokenAPI, logoutUser, setAccessToken, setRefreshFunction, msUntilExpiry, installAuthRetry, tokenUser } from '../lib/user';
import { endWebmailSession } from '../lib/webmail/api';

interface DecodedToken {
    username: string;
    nid: number;
    isAdmin: boolean;
    isModerator: boolean;
    welcomeIntro: boolean;
    exp: number;
}

interface Notification {
    id: number;
    icon: string;
    title: string;
    message: string;
    type: 'success' | 'error' | 'info' | 'warning';
}

interface UserState {
    accessToken: string | null;
    refreshToken: string | null;
    username: string | null;
    uid: number | null;
    admin: boolean | null;
    moderator: boolean | null;
    welcomeIntro: boolean | null;
    notifications: Notification[];
}

type Action =
    | { type: 'SET_ACCESS_TOKEN'; payload: string | null }
    | { type: 'SET_REFRESH_TOKEN'; payload: string | null }
    | { type: 'SET_USERNAME'; payload: string | null }
    | { type: 'SET_UID'; payload: number | null }
    | { type: 'SET_ADMIN'; payload: boolean | null }
    | { type: 'SET_MODERATOR'; payload: boolean | null }
    | { type: 'SET_WELCOME_INTRO'; payload: boolean | null }
    | { type: 'LOGOUT' }
    | { type: 'ADD_NOTIFICATION'; payload: Omit<Notification, 'id'> }
    | { type: 'REMOVE_NOTIFICATION'; payload: number };

const initialState: UserState = {
    accessToken: null,
    refreshToken: null,
    username: null,
    uid: null,
    admin: null,
    moderator: null,
    welcomeIntro: null,
    notifications: [],
};

const userReducer = (state: UserState, action: Action): UserState => {
    switch (action.type) {
        case 'SET_ACCESS_TOKEN':
            setAccessToken(action.payload);
            return { ...state, accessToken: action.payload };
            
        case 'SET_REFRESH_TOKEN':
            // The real one is an httponly cookie so this only says it exists
            return { ...state, refreshToken: action.payload };
            
        case 'SET_USERNAME':
            return { ...state, username: action.payload };
        case 'SET_UID':
            return { ...state, uid: action.payload };
        case 'SET_ADMIN':
            return { ...state, admin: action.payload };
        case 'SET_MODERATOR':
            return { ...state, moderator: action.payload };
        case 'SET_WELCOME_INTRO':
            return { ...state, welcomeIntro: action.payload };
        case 'LOGOUT':
            // First because it needs the access token
            endWebmailSession();
            setAccessToken(null);
            logoutUser().catch(() => {});
            clearVault().catch(() => {});
            return {
                ...initialState,
                notifications: state.notifications
            };
        case 'ADD_NOTIFICATION':
            const id = Date.now();
            const newNotification = { ...action.payload, id };
            return { 
                ...state, 
                notifications: [...state.notifications, newNotification] 
            };
        case 'REMOVE_NOTIFICATION':
            return {
                ...state,
                notifications: state.notifications.filter((n) => n.id !== action.payload),
            };
        default:
            return state;
    }
};

const UserContext = createContext<{
    state: UserState;
    dispatch: React.Dispatch<Action>;
    login: (username: string, password: string, totpCode?: string) => Promise<any>;
    refreshUser: (force?: boolean) => Promise<void>;
    logout: () => void;
    addNotification: (notification: Omit<Notification, 'id'>) => void;
} | undefined>(undefined);

// Paused while a page still has something to show, like recovery codes
export const signOut = { paused: false };

export const UserProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [state, dispatch] = useReducer(userReducer, initialState);
    const refreshTimeoutRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const isRefreshingRef = useRef(false);
    const lastRefreshTimeRef = useRef<number>(0);
    
    const stateRef = useRef(state);
    useEffect(() => {
        stateRef.current = state;
    }, [state]);

    const refreshPromiseRef = useRef<Promise<void> | null>(null);

    // force is for when the api 401s us
    const refreshUser = async (force = false) => {
        // one refresh at a time, everyone else gets in line
        if (refreshPromiseRef.current) return refreshPromiseRef.current;

        const now = Date.now();
        if (!force && now - lastRefreshTimeRef.current < 5000) return;

        const token = stateRef.current.accessToken;
        if (!force && token && msUntilExpiry(token) > 60000) return;

        isRefreshingRef.current = true;
        lastRefreshTimeRef.current = now;

        refreshPromiseRef.current = (async () => {
            try {
                const data = await refreshTokenAPI();

                if (data.accessToken) {
                    // Someone else signed in from another tab so nothing here is theirs
                    const user = tokenUser();
                    if (user && user.id !== tokenUser(data.accessToken)?.id) {
                        folderKeys.clear();
                        return window.location.reload();
                    }
                    // Before react re-renders so retried requests use it
                    setAccessToken(data.accessToken);
                    dispatch({ type: 'SET_ACCESS_TOKEN', payload: data.accessToken });
                    if (!stateRef.current.refreshToken) {
                        dispatch({ type: 'SET_REFRESH_TOKEN', payload: 'httponly' });
                    }
                }
                if (data.error === 'Invalid refresh token' && !signOut.paused) {
                    console.error('Invalid token, logging out');
                    dispatch({ type: 'LOGOUT' });
                }
            } catch (error) {
                // chrome waking up from a nap shouldn't log anyone out
                console.error('Error refreshing token:', error);
                lastRefreshTimeRef.current = 0;
            } finally {
                isRefreshingRef.current = false;
                refreshPromiseRef.current = null;
            }
        })();

        return refreshPromiseRef.current;
    };

    useEffect(() => {
        setRefreshFunction(refreshUser);
        installAuthRetry();
    }, []);

    useEffect(() => {
        refreshUser();
    }, []);

    // chrome sleeps through long timers so keep checking the clock instead
    useEffect(() => {
        const check = () => {
            dropIdleKeys().catch(() => {});
            if (stateRef.current.accessToken) refreshUser();
        };
        const onVisible = () => {
            if (!document.hidden) check();
        };

        check();
        refreshTimeoutRef.current = setInterval(check, 15000);
        document.addEventListener('visibilitychange', onVisible);
        window.addEventListener('focus', check);
        window.addEventListener('online', check);
        window.addEventListener('pageshow', check);

        return () => {
            if (refreshTimeoutRef.current) clearInterval(refreshTimeoutRef.current);
            refreshTimeoutRef.current = null;
            document.removeEventListener('visibilitychange', onVisible);
            window.removeEventListener('focus', check);
            window.removeEventListener('online', check);
            window.removeEventListener('pageshow', check);
        };
    }, []);

    useEffect(() => {
        if (state.accessToken) {
            try {
                const decodedToken = jwtDecode<DecodedToken>(state.accessToken);
                dispatch({ type: 'SET_USERNAME', payload: decodedToken.username });
                dispatch({ type: 'SET_UID', payload: decodedToken.nid });
                dispatch({ type: 'SET_ADMIN', payload: decodedToken.isAdmin });
                dispatch({ type: 'SET_MODERATOR', payload: decodedToken.isModerator });
                dispatch({ type: 'SET_WELCOME_INTRO', payload: decodedToken.welcomeIntro ?? false });
            } catch (error) {
                console.error("Error decoding the access token:", error);
                dispatch({ type: 'LOGOUT' });
            }
        }
    }, [state.accessToken]);

    const login = async (username: string, password: string, totpCode?: string) => {
        try {
            const data = await loginUser(username, password, totpCode);
            if (data.error) return data;
            
            if (data.accessToken) {
                dispatch({ type: 'SET_ACCESS_TOKEN', payload: data.accessToken });
            }
            
            return data;
        } catch (error) {
            console.error('Login error:', error);
            throw error;
        }
    };

    const logout = () => {
        folderKeys.clear();
        dispatch({ type: 'LOGOUT' });
    };

    const addNotification = (notification: Omit<Notification, 'id'>) => {
        const id = Date.now();
        dispatch({ type: 'ADD_NOTIFICATION', payload: notification });
        setTimeout(() => {
            dispatch({ type: 'REMOVE_NOTIFICATION', payload: id });
        }, 5000);
    };

    return (
        <UserContext.Provider value={{ 
            state, 
            dispatch, 
            login, 
            refreshUser, 
            logout,
            addNotification 
        }}>
            {children}
        </UserContext.Provider>
    );
};

export const useUser = () => {
    const context = useContext(UserContext);
    if (!context) {
        throw new Error('useUser must be used within a UserProvider');
    }
    return context;
};