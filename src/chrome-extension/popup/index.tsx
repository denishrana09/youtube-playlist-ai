import '../global.css';
import { useState, useEffect } from 'react';

export const Popup = () => {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [clientIdConfigured, setClientIdConfigured] = useState(false);
  const [status, setStatus] = useState('');

  // Check authentication status when the component mounts
  useEffect(() => {
    // Check if the client ID is configured
    chrome.storage.sync.get(['oauthClientId'], (result) => {
      setClientIdConfigured(!!result.oauthClientId);
    });

    // Check authentication status
    chrome.runtime.sendMessage({ action: 'getAuthStatus' }, (response) => {
      if (response && response.isAuthenticated) {
        setIsLoggedIn(true);
      }
    });
  }, []);

  const handleLogin = () => {
    setStatus('Logging in...');
    chrome.runtime.sendMessage({ action: 'login' }, (response) => {
      if (response && response.success) {
        setIsLoggedIn(true);
        setStatus('Login successful!');
      } else {
        setStatus('Login failed: ' + (response.error || 'Unknown error'));
      }
      
      setTimeout(() => {
        setStatus('');
      }, 3000);
    });
  };

  const handleLogout = () => {
    setStatus('Logging out...');
    chrome.runtime.sendMessage({ action: 'logout' }, (response) => {
      if (response && response.success) {
        setIsLoggedIn(false);
        setStatus('Logged out successfully!');
      } else {
        setStatus('Logout failed: ' + (response.error || 'Unknown error'));
      }
      
      setTimeout(() => {
        setStatus('');
      }, 3000);
    });
  };

  const openOptions = () => {
    chrome.runtime.openOptionsPage();
  };

  return (
    <div className="p-6 w-80">
      <h1 className="text-2xl font-bold mb-4">YouTube Smart Playlist</h1>
      
      <div className="mb-4 p-4 bg-gray-100 rounded-lg">
        <div className="flex items-center justify-between mb-2">
          <span className="font-medium">Authentication Status:</span>
          <span className={isLoggedIn ? "text-green-600 font-semibold" : "text-red-600 font-semibold"}>
            {isLoggedIn ? "Logged In" : "Not Logged In"}
          </span>
        </div>
        
        {isLoggedIn ? (
          <button 
            onClick={handleLogout}
            className="w-full bg-red-500 hover:bg-red-700 text-white font-bold py-2 px-4 rounded"
          >
            Logout
          </button>
        ) : (
          <div>
            {!clientIdConfigured && (
              <div className="mb-2 text-sm text-yellow-700 bg-yellow-100 p-2 rounded">
                Client ID not configured. Please set it in options.
              </div>
            )}
            <button 
              onClick={handleLogin}
              className="w-full bg-blue-500 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded mb-2"
              disabled={!clientIdConfigured}
            >
              Login to YouTube
            </button>
          </div>
        )}
        
        {status && (
          <div className="mt-2 text-sm text-center text-gray-700">{status}</div>
        )}
      </div>
      
      <div className="border-t pt-4">
        <button 
          onClick={openOptions}
          className="w-full bg-gray-200 hover:bg-gray-300 text-gray-800 font-medium py-2 px-4 rounded"
        >
          Open Settings
        </button>
        
        <div className="mt-4 text-xs text-gray-500">
          <p>Click the "Add to Smart Playlist" button on any YouTube video to organize it with AI.</p>
          <p className="mt-1">For help with setup, see the included documentation.</p>
        </div>
      </div>
    </div>
  );
};

export default Popup;
