import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { ChannelInfo, AuthStatusResponse } from '../oauth';

interface AuthContextType {
  isAuthenticated: boolean;
  currentChannel: ChannelInfo | null;
  availableChannels: ChannelInfo[];
  isLoading: boolean;
  error: string | null;
  login: () => Promise<{success: boolean, message?: string, channels?: ChannelInfo[]}>;
  logout: () => Promise<{success: boolean, message?: string}>;
  selectChannel: (channelId: string) => Promise<{success: boolean, message?: string}>;
  refreshAuthStatus: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

interface AuthProviderProps {
  children: ReactNode;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [currentChannel, setCurrentChannel] = useState<ChannelInfo | null>(null);
  const [availableChannels, setAvailableChannels] = useState<ChannelInfo[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refreshAuthStatus = async (): Promise<void> => {
    try {
      setIsLoading(true);
      setError(null);
      
      const response: AuthStatusResponse = await new Promise((resolve) => {
        chrome.runtime.sendMessage({ action: 'getAuthStatus' }, resolve);
      });
      
      setIsAuthenticated(response.isAuthenticated);
      setCurrentChannel(response.currentChannel || null);
      setAvailableChannels(response.availableChannels || []);
      
      if (response.error) {
        setError(response.error);
      }
    } catch (err) {
      setError('Failed to check authentication status');
      console.error('Auth status check error:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    refreshAuthStatus();
  }, []);

  const login = async (): Promise<{success: boolean, message?: string, channels?: ChannelInfo[]}> => {
    try {
      setIsLoading(true);
      setError(null);
      
      const response = await new Promise<{success: boolean, message?: string, channels?: ChannelInfo[], error?: string}>(
        (resolve) => {
          chrome.runtime.sendMessage({ action: 'login' }, resolve);
        }
      );
      
      if (response.success) {
        // If channels are returned, we need channel selection
        if (response.channels && response.channels.length > 0) {
          setAvailableChannels(response.channels);
          return { 
            success: true, 
            message: 'Please select a channel',
            channels: response.channels
          };
        }
        
        // Otherwise refresh auth status to get the selected channel
        await refreshAuthStatus();
        return { success: true, message: response.message || 'Login successful' };
      } else {
        setError(response.error || 'Login failed');
        return { success: false, message: response.error || 'Login failed' };
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Login failed';
      setError(errorMessage);
      return { success: false, message: errorMessage };
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async (): Promise<{success: boolean, message?: string}> => {
    try {
      setIsLoading(true);
      setError(null);
      
      const response = await new Promise<{success: boolean, message?: string, error?: string}>(
        (resolve) => {
          chrome.runtime.sendMessage({ action: 'logout' }, resolve);
        }
      );
      
      if (response.success) {
        setIsAuthenticated(false);
        setCurrentChannel(null);
        return { success: true, message: response.message || 'Logout successful' };
      } else {
        setError(response.error || 'Logout failed');
        return { success: false, message: response.error || 'Logout failed' };
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Logout failed';
      setError(errorMessage);
      return { success: false, message: errorMessage };
    } finally {
      setIsLoading(false);
    }
  };

  const selectChannel = async (channelId: string): Promise<{success: boolean, message?: string}> => {
    try {
      setIsLoading(true);
      setError(null);
      
      const response = await new Promise<{success: boolean, message?: string, error?: string}>(
        (resolve) => {
          chrome.runtime.sendMessage({ action: 'selectChannel', channelId }, resolve);
        }
      );
      
      if (response.success) {
        // Refresh auth status to get the selected channel
        await refreshAuthStatus();
        return { success: true, message: response.message || 'Channel selected successfully' };
      } else {
        setError(response.error || 'Failed to select channel');
        return { success: false, message: response.error || 'Failed to select channel' };
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Channel selection failed';
      setError(errorMessage);
      return { success: false, message: errorMessage };
    } finally {
      setIsLoading(false);
    }
  };

  const value = {
    isAuthenticated,
    currentChannel,
    availableChannels,
    isLoading,
    error,
    login,
    logout,
    selectChannel,
    refreshAuthStatus
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export default AuthProvider; 