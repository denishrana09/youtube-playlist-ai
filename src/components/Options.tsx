import { useState, useEffect, ChangeEvent, FormEvent } from 'react';

const Options = () => {
  const [apiKey, setApiKey] = useState<string>('');
  const [defaultPlaylists, setDefaultPlaylists] = useState<string[]>([]);
  const [newPlaylist, setNewPlaylist] = useState<string>('');
  const [status, setStatus] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);

  // Load saved settings
  useEffect(() => {
    chrome.storage.sync.get(['openaiApiKey', 'defaultPlaylists'], (result) => {
      if (result.openaiApiKey) {
        setApiKey(result.openaiApiKey);
      }
      
      if (result.defaultPlaylists && Array.isArray(result.defaultPlaylists)) {
        setDefaultPlaylists(result.defaultPlaylists);
      }
      
      setLoading(false);
    });
  }, []);

  // Save API key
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

  if (loading) {
    return <div className="max-w-3xl mx-auto p-8">Loading settings...</div>;
  }

  return (
    <div className="max-w-3xl mx-auto p-8 font-sans bg-gray-50 text-gray-800">
      <h1 className="text-2xl mb-6 text-[#065fd4]">YouTube Smart Playlist Organizer</h1>
      
      <section className="bg-white rounded-lg p-6 mb-6 shadow-sm">
        <h2 className="text-xl mt-0 mb-3 text-gray-800">OpenAI API Key</h2>
        <p className="text-gray-600 mb-4 leading-relaxed">Enter your OpenAI API key to enable AI-powered playlist suggestions.</p>
        
        <form onSubmit={handleApiKeySave}>
          <div className="mb-4">
            <label htmlFor="api-key" className="block mb-2 font-medium">OpenAI API Key</label>
            <input
              type="password"
              id="api-key"
              value={apiKey}
              onChange={(e: ChangeEvent<HTMLInputElement>) => setApiKey(e.target.value)}
              placeholder="sk-..."
              className="w-full px-3 py-2.5 border border-gray-300 rounded text-sm focus:border-[#065fd4] focus:outline-none"
            />
          </div>
          
          <button 
            type="submit" 
            className="bg-[#065fd4] text-white border-none rounded px-4 py-2.5 text-sm font-medium cursor-pointer transition-colors hover:bg-[#0357b8]"
          >
            Save API Key
          </button>
        </form>
      </section>
      
      <section className="bg-white rounded-lg p-6 mb-6 shadow-sm">
        <h2 className="text-xl mt-0 mb-3 text-gray-800">Default Playlists</h2>
        <p className="text-gray-600 mb-4 leading-relaxed">These playlists will be used as suggestions for video categorization.</p>
        
        <ul className="list-none p-0 m-0 mb-5">
          {defaultPlaylists.map((playlist, index) => (
            <li key={index} className="flex justify-between items-center py-3 px-4 border-b border-gray-200 last:border-b-0">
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
              className="w-full px-3 py-2.5 border border-gray-300 rounded text-sm focus:border-[#065fd4] focus:outline-none"
            />
          </div>
          
          <button 
            type="submit" 
            className="bg-gray-100 text-gray-800 border-none rounded px-4 py-2.5 text-sm font-medium cursor-pointer transition-colors hover:bg-gray-200"
          >
            Add Playlist
          </button>
        </form>
      </section>
      
      {status && (
        <div className="bg-green-50 text-green-700 py-4 px-4 rounded text-center mb-6 animate-fadeIn">
          {status}
        </div>
      )}
      
      <footer className="text-center mt-8 pt-4 border-t border-gray-200 text-gray-500 text-sm">
        <p>© 2023 YouTube Smart Playlist Organizer</p>
        <p><a href="https://github.com/yourusername/youtube-smart-playlist" target="_blank" rel="noreferrer" className="text-[#065fd4] no-underline hover:underline">GitHub</a></p>
      </footer>
    </div>
  );
};

export default Options; 