import React, { useState, useEffect } from 'react';

interface Playlist {
  id: string;
  title: string;
  itemCount: number;
  description: string;
}

interface PlaylistSuggestion {
  existingPlaylist: string | null;
  newPlaylists: string[];
  confidence: number;
}

interface PlaylistModalProps {
  videoData: {
    videoId: string;
    title: string;
    channel: string;
    url: string;
  };
  suggestions: PlaylistSuggestion;
  onClose: () => void;
  onAddToPlaylist: (playlistId: string, playlistName: string) => void;
  onCreatePlaylist: (playlistName: string) => void;
}

const PlaylistModal: React.FC<PlaylistModalProps> = ({
  videoData,
  suggestions,
  onClose,
  onAddToPlaylist,
  onCreatePlaylist
}) => {
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedPlaylist, setSelectedPlaylist] = useState<string>('');
  const [newPlaylistName, setNewPlaylistName] = useState<string>('');
  const [creatingPlaylist, setCreatingPlaylist] = useState<boolean>(false);
  
  // Load playlists on mount
  useEffect(() => {
    // Request playlists from background script
    chrome.runtime.sendMessage({ action: 'getUserPlaylists' }, (response) => {
      if (response && response.success) {
        setPlaylists(response.playlists);
        
        // If an existing playlist is suggested, select it by default
        if (suggestions.existingPlaylist) {
          const suggestedPlaylist = response.playlists.find(
            (p: Playlist) => p.title === suggestions.existingPlaylist
          );
          if (suggestedPlaylist) {
            setSelectedPlaylist(suggestedPlaylist.id);
          }
        }
      }
      setLoading(false);
    });
  }, [suggestions.existingPlaylist]);

  // Handle adding to selected playlist
  const handleAddToPlaylist = () => {
    if (selectedPlaylist) {
      const playlist = playlists.find(p => p.id === selectedPlaylist);
      if (playlist) {
        onAddToPlaylist(selectedPlaylist, playlist.title);
      }
    }
  };

  // Handle creating a new playlist
  const handleCreatePlaylist = () => {
    if (newPlaylistName.trim()) {
      onCreatePlaylist(newPlaylistName.trim());
    }
  };

  // Toggle between selecting existing and creating new
  const toggleCreatingPlaylist = (suggestedName = '') => {
    setCreatingPlaylist(!creatingPlaylist);
    if (suggestedName) {
      setNewPlaylistName(suggestedName);
    }
  };

  // Handle click outside to close
  const handleOutsideClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  return (
    <div className="ytp-smart-playlist-modal" onClick={handleOutsideClick}>
      <div className="ytp-smart-playlist-modal-content">
        <div className="ytp-smart-playlist-modal-header">
          <h3>Add to Playlist</h3>
          <p>{videoData.title}</p>
        </div>
        
        {loading ? (
          <div className="ytp-smart-playlist-loading">Loading playlists...</div>
        ) : (
          <>
            {!creatingPlaylist ? (
              <>
                <ul className="ytp-smart-playlist-list">
                  {playlists.map((playlist) => (
                    <li 
                      key={playlist.id} 
                      className={`ytp-smart-playlist-item ${
                        playlist.title === suggestions.existingPlaylist ? 'suggested' : ''
                      }`}
                      onClick={() => setSelectedPlaylist(playlist.id)}
                    >
                      <div className="ytp-smart-playlist-item-icon">
                        <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M21 15V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                          <path d="M14 3v4a1 1 0 0 0 1 1h4"></path>
                          <path d="M17 21v-2a4 4 0 0 0-4-4H5"></path>
                          <path d="M7 11l2-2-2-2"></path>
                        </svg>
                      </div>
                      
                      <div className="ytp-smart-playlist-item-details">
                        <div className="ytp-smart-playlist-item-title">{playlist.title}</div>
                        <div className="ytp-smart-playlist-item-count">{playlist.itemCount} videos</div>
                      </div>
                      
                      {playlist.title === suggestions.existingPlaylist && (
                        <div className="ytp-smart-playlist-item-suggested-badge">
                          Suggested
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
                
                {suggestions.newPlaylists.length > 0 && (
                  <div className="ytp-smart-playlist-suggestions">
                    <p>Or create a new playlist:</p>
                    <div className="ytp-smart-playlist-new-suggestions">
                      {suggestions.newPlaylists.map((name, index) => (
                        <button 
                          key={index} 
                          className="ytp-smart-playlist-suggestion-pill"
                          onClick={() => toggleCreatingPlaylist(name)}
                        >
                          {name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                
                <div className="ytp-smart-playlist-modal-footer">
                  <button onClick={onClose} className="ytp-smart-playlist-btn ytp-smart-playlist-btn-cancel">
                    Cancel
                  </button>
                  <button 
                    onClick={() => toggleCreatingPlaylist()} 
                    className="ytp-smart-playlist-btn ytp-smart-playlist-btn-create-new"
                  >
                    Create New
                  </button>
                  <button 
                    onClick={handleAddToPlaylist} 
                    className="ytp-smart-playlist-btn ytp-smart-playlist-btn-add"
                    disabled={!selectedPlaylist}
                  >
                    Add
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="ytp-smart-playlist-create-new">
                  <div className="ytp-smart-playlist-form-group">
                    <label htmlFor="new-playlist-name">Playlist Name</label>
                    <input
                      type="text"
                      id="new-playlist-name"
                      value={newPlaylistName}
                      onChange={(e) => setNewPlaylistName(e.target.value)}
                      placeholder="Enter playlist name"
                      autoFocus
                    />
                  </div>
                </div>
                
                <div className="ytp-smart-playlist-modal-footer">
                  <button onClick={() => toggleCreatingPlaylist()} className="ytp-smart-playlist-btn ytp-smart-playlist-btn-cancel">
                    Back
                  </button>
                  <button 
                    onClick={handleCreatePlaylist} 
                    className="ytp-smart-playlist-btn ytp-smart-playlist-btn-create"
                    disabled={!newPlaylistName.trim()}
                  >
                    Create & Add
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default PlaylistModal; 