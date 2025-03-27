import React, { useState } from 'react';
import { useAuth } from './AuthProvider';
import ChannelSelector from './ChannelSelector';

const AuthStatus: React.FC = () => {
  const { 
    isAuthenticated, 
    currentChannel, 
    availableChannels,
    isLoading, 
    error, 
    login, 
    logout 
  } = useAuth();
  
  const [showChannelSelector, setShowChannelSelector] = useState(false);
  const [loginInProgress, setLoginInProgress] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  
  const handleLogin = async () => {
    setLoginInProgress(true);
    setStatusMessage(null);
    
    try {
      const result = await login();
      
      if (result.success) {
        if (result.channels && result.channels.length > 0) {
          setShowChannelSelector(true);
          setStatusMessage('Please select a YouTube channel to continue');
        } else {
          setStatusMessage('Login successful');
        }
      } else {
        setStatusMessage(result.message || 'Login failed');
      }
    } catch (err) {
      setStatusMessage('Login failed: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setLoginInProgress(false);
    }
  };
  
  const handleLogout = async () => {
    setStatusMessage(null);
    
    try {
      const result = await logout();
      setStatusMessage(result.message || 'Logout successful');
    } catch (err) {
      setStatusMessage('Logout failed: ' + (err instanceof Error ? err.message : String(err)));
    }
  };
  
  const handleChannelSelected = () => {
    setShowChannelSelector(false);
    setStatusMessage('Channel selected successfully');
  };
  
  // Loading state
  if (isLoading && !loginInProgress) {
    return (
      <div className="p-4 text-center">
        <div className="animate-pulse">Checking authentication status...</div>
      </div>
    );
  }
  
  // Channel selector
  if (showChannelSelector) {
    return <ChannelSelector onChannelSelected={handleChannelSelected} />;
  }
  
  return (
    <div className="p-4">
      {error && (
        <div className="bg-red-100 border border-red-400 text-red-700 p-2 mb-4 rounded">
          {error}
        </div>
      )}
      
      {statusMessage && (
        <div className="bg-blue-100 border border-blue-400 text-blue-700 p-2 mb-4 rounded">
          {statusMessage}
        </div>
      )}
      
      <div className="flex flex-col items-center">
        {isAuthenticated ? (
          <>
            <div className="mb-4 text-center">
              <div className="text-lg font-medium">Logged in to YouTube</div>
              {currentChannel && (
                <div className="text-gray-600">Channel: {currentChannel.title}</div>
              )}
            </div>
            
            {availableChannels.length > 1 && (
              <button
                onClick={() => setShowChannelSelector(true)}
                className="mb-2 bg-blue-100 text-blue-800 px-4 py-2 rounded hover:bg-blue-200"
              >
                Switch Channel
              </button>
            )}
            
            <button
              onClick={handleLogout}
              className="bg-red-500 text-white px-4 py-2 rounded hover:bg-red-600"
              disabled={loginInProgress}
            >
              Sign Out
            </button>
          </>
        ) : (
          <button
            onClick={handleLogin}
            className="bg-[#065fd4] text-white px-4 py-2 rounded hover:bg-[#0357b8]"
            disabled={loginInProgress}
          >
            {loginInProgress ? 'Signing in...' : 'Sign In with YouTube'}
          </button>
        )}
      </div>
    </div>
  );
};

export default AuthStatus; 