import '../global.css';
import { useState, useEffect, ChangeEvent, FormEvent } from 'react';

const Options = () => {
  // OAuth related state
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  // OpenAI and playlists related state
  const [apiKey, setApiKey] = useState('');
  const [defaultPlaylists, setDefaultPlaylists] = useState<string[]>([]);
  const [newPlaylist, setNewPlaylist] = useState('');
  const [currentChannel, setCurrentChannel] = useState<{ id: string; title: string } | null>(null);

  // Shared state
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Load existing settings
    chrome.storage.sync.get(['openaiApiKey', 'defaultPlaylists'], (result) => {
      if (result.openaiApiKey) {
        setApiKey(result.openaiApiKey);
      }

      if (result.defaultPlaylists && Array.isArray(result.defaultPlaylists)) {
        setDefaultPlaylists(result.defaultPlaylists);
      }

      setLoading(false);
    });

    // Check if user is logged in
    chrome.runtime.sendMessage({ action: 'getAuthStatus' }, (response) => {
      if (response && response.isAuthenticated) {
        setIsLoggedIn(true);
        setCurrentChannel(response.currentChannel);
      }
    });
  }, []);

  // Save OpenAI API Key
  const handleApiKeySave = (e: FormEvent) => {
    e.preventDefault();

    chrome.storage.sync.set({ openaiApiKey: apiKey }, () => {
      setStatus('API key saved successfully!');
      setTimeout(() => setStatus(''), 3000);
    });
  };

  // Handle adding a new default playlist
  const handleAddPlaylist = (e: FormEvent) => {
    e.preventDefault();

    if (!newPlaylist.trim()) return;

    const updatedPlaylists = [...defaultPlaylists, newPlaylist.trim()];

    chrome.storage.sync.set({ defaultPlaylists: updatedPlaylists }, () => {
      setDefaultPlaylists(updatedPlaylists);
      setNewPlaylist('');
      setStatus('Playlist added successfully!');
      setTimeout(() => setStatus(''), 3000);
    });
  };

  // Handle removing a playlist
  const handleRemovePlaylist = (index: number) => {
    const updatedPlaylists = defaultPlaylists.filter((_, i) => i !== index);

    chrome.storage.sync.set({ defaultPlaylists: updatedPlaylists }, () => {
      setDefaultPlaylists(updatedPlaylists);
      setStatus('Playlist removed successfully!');
      setTimeout(() => setStatus(''), 3000);
    });
  };

  // OAuth login/logout handlers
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
    chrome.runtime.sendMessage({ action: 'logout' }, (response) => {
      if (response && response.success) {
        setIsLoggedIn(false);
        setStatus('Logged out successfully!');
      } else {
        setStatus('Logout failed');
      }

      setTimeout(() => {
        setStatus('');
      }, 3000);
    });
  };

  if (loading) {
    return <div className="max-w-3xl mx-auto p-8">Loading settings...</div>;
  }

  return (
    <div className="p-8 max-w-3xl mx-auto">
      <h1 className="text-3xl font-bold mb-6">YouTube Smart Playlist Organizer Settings</h1>

      {/* YouTube Account Section */}
      <div className="bg-white shadow-md rounded-lg p-6 mb-6">
        <h2 className="text-xl font-semibold mb-4">YouTube Account</h2>

        <div className="mb-4">
          <p className="text-gray-700">
            Status:{' '}
            <span
              className={isLoggedIn ? 'text-green-500 font-semibold' : 'text-red-500 font-semibold'}
            >
              {isLoggedIn ? 'Logged in' : 'Not logged in'}
            </span>
          </p>
          {isLoggedIn && (
            <p>
              <div>
                <span className="text-gray-500 font-semibold">
                  Authenticated with YouTube channel:{' '}
                </span>
                <a
                  href={`https://www.youtube.com/channel/${currentChannel?.id}`}
                  className="text-blue-500 hover:text-blue-700 font-bold"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {currentChannel?.title}
                </a>
              </div>
            </p>
          )}
        </div>

        <div className="flex items-center">
          {isLoggedIn ? (
            <button
              className="bg-red-500 hover:bg-red-700 text-white font-bold py-2 px-4 rounded focus:outline-none focus:shadow-outline"
              onClick={handleLogout}
            >
              Logout
            </button>
          ) : (
            <button
              className="bg-blue-500 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded focus:outline-none focus:shadow-outline"
              onClick={handleLogin}
            >
              Login to YouTube
            </button>
          )}
        </div>
      </div>

      {/* OpenAI API Key Section */}
      <div className="bg-white shadow-md rounded-lg p-6 mb-6">
        <h2 className="text-xl font-semibold mb-4">OpenAI API Key</h2>
        <p className="text-gray-600 mb-4 leading-relaxed">
          Enter your OpenAI API key to enable AI-powered playlist suggestions.
        </p>

        <form onSubmit={handleApiKeySave}>
          <div className="mb-4">
            <label htmlFor="api-key" className="block mb-2 font-medium">
              OpenAI API Key
            </label>
            <input
              type="password"
              id="api-key"
              value={apiKey}
              onChange={(e: ChangeEvent<HTMLInputElement>) => setApiKey(e.target.value)}
              placeholder="sk-..."
              className="w-full px-3 py-2.5 border border-gray-300 rounded text-sm focus:outline-none focus:shadow-outline"
            />
          </div>

          <button
            type="submit"
            className="bg-blue-500 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded focus:outline-none focus:shadow-outline"
          >
            Save API Key
          </button>
        </form>
      </div>

      {/* Default Playlists Section */}
      <div className="bg-white shadow-md rounded-lg p-6 mb-6">
        <h2 className="text-xl font-semibold mb-4">Default Playlists</h2>
        <p className="text-gray-600 mb-4 leading-relaxed">
          These playlists will be used as suggestions for video categorization.
        </p>

        <ul className="list-none p-0 m-0 mb-5">
          {defaultPlaylists.map((playlist, index) => (
            <li
              key={index}
              className="flex justify-between items-center py-3 px-4 border-b border-gray-200 last:border-b-0"
            >
              <span>{playlist}</span>
              <button
                onClick={() => handleRemovePlaylist(index)}
                className="bg-gray-100 text-gray-500 border-none rounded px-3 py-1.5 text-xs cursor-pointer transition-all hover:bg-red-500 hover:text-white"
              >
                Remove
              </button>
            </li>
          ))}
        </ul>

        <form onSubmit={handleAddPlaylist} className="flex items-end sm:flex-row flex-col">
          <div className="flex-grow sm:mr-3 sm:mb-0 mb-3 w-full">
            <input
              type="text"
              value={newPlaylist}
              onChange={(e: ChangeEvent<HTMLInputElement>) => setNewPlaylist(e.target.value)}
              placeholder="Add new playlist category..."
              className="w-full px-3 py-2.5 border border-gray-300 rounded text-sm focus:outline-none focus:shadow-outline"
            />
          </div>

          <button
            type="submit"
            className="bg-gray-100 text-gray-800 border-none rounded px-4 py-2.5 text-sm font-medium cursor-pointer transition-colors hover:bg-gray-200"
          >
            Add Playlist
          </button>
        </form>
      </div>

      {/* Status Message */}
      {status && (
        <div className="bg-green-50 text-green-700 py-4 px-4 rounded text-center mb-6 animate-fadeIn">
          {status}
        </div>
      )}

      {/* Footer */}
      <footer className="text-center mt-8 pt-4 border-t border-gray-200 text-gray-500 text-sm">
        <p>© 2025 YouTube Smart Playlist Organizer</p>
      </footer>
    </div>
  );
};

export default Options;
