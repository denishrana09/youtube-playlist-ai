import { useState, useEffect } from 'react';
import AuthStatus from './AuthStatus';
import { AuthProvider } from './AuthProvider';

const Popup = () => {
  const [apiKeySet, setApiKeySet] = useState<boolean>(false);
  const [activeTabInfo, setActiveTabInfo] = useState<{
    isYouTube: boolean;
    videoId?: string;
    title?: string;
  }>({
    isYouTube: false
  });

  // Check if API key is set on load
  useEffect(() => {
    chrome.storage.sync.get(['openaiApiKey'], (result) => {
      setApiKeySet(!!result.openaiApiKey);
    });
    
    // Get active tab info
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const activeTab = tabs[0];
      if (!activeTab?.url) return;
      
      const url = new URL(activeTab.url);
      const isYouTube = url.hostname.includes('youtube.com');
      
      if (isYouTube) {
        const videoId = url.searchParams.get('v') || '';
        setActiveTabInfo({
          isYouTube: true,
          videoId,
          title: activeTab.title || 'YouTube Video'
        });
      }
    });
  }, []);

  // Handle opening options page
  const openOptions = () => {
    chrome.runtime.openOptionsPage();
  };

  // Handle classify current video
  const classifyCurrentVideo = () => {
    if (!activeTabInfo.isYouTube || !activeTabInfo.videoId) return;
    
    try {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const activeTab = tabs[0];
        if (!activeTab?.id) return;
        
        try {
          chrome.tabs.sendMessage(activeTab.id, {
            action: 'classifyCurrentVideo'
          }, () => {
            // Check for errors in the sendMessage call
            if (chrome.runtime.lastError) {
              console.error('Error sending message to content script:', chrome.runtime.lastError);
              // We could show an error message here, but the popup might be closed already
            }
          });
        } catch (e) {
          console.error('Failed to send message to content script:', e);
        }
      });
    } catch (e) {
      console.error('Error in classifyCurrentVideo:', e);
    }
  };

  return (
    <AuthProvider>
      <div className="w-80 overflow-hidden font-sans">
        <header className="bg-[#065fd4] text-white p-4 text-center">
          <h1 className="m-0 text-xl font-medium">YouTube Smart Playlist</h1>
        </header>
        
        <div className="p-4 bg-white">
          {!apiKeySet ? (
            <div className="mb-4">
              <p className="mt-0 mb-4 text-gray-600">Please set your OpenAI API key to use this extension.</p>
              <button 
                onClick={openOptions} 
                className="bg-[#065fd4] text-white border-none rounded px-4 py-2 text-sm font-medium cursor-pointer transition-colors hover:bg-[#0357b8]"
              >
                Open Settings
              </button>
            </div>
          ) : (
            <>
              {/* Authentication Status */}
              <div className="mb-4 border-b pb-4">
                <h2 className="text-lg font-medium mb-2">YouTube Account</h2>
                <AuthStatus />
              </div>
              
              {/* Video Actions (only if authenticated) */}
              {activeTabInfo.isYouTube && (
                <div className="mb-4">
                  <h2 className="text-lg font-medium mb-2">Current Video</h2>
                  {activeTabInfo.videoId ? (
                    <>
                      <p className="text-sm text-gray-800 whitespace-nowrap overflow-hidden text-ellipsis max-w-full font-medium mb-3">
                        {activeTabInfo.title}
                      </p>
                      <button 
                        onClick={classifyCurrentVideo} 
                        className="w-full bg-[#065fd4] text-white border-none rounded px-4 py-2.5 mt-2 text-sm font-medium cursor-pointer transition-colors hover:bg-[#0357b8]"
                      >
                        Add to Smart Playlist
                      </button>
                    </>
                  ) : (
                    <p className="m-0">No video detected on this page.</p>
                  )}
                </div>
              )}
              
              <div className="mt-4 flex justify-center">
                <button 
                  onClick={openOptions} 
                  className="bg-gray-100 text-gray-800 border-none rounded px-4 py-2 text-sm font-medium cursor-pointer transition-colors hover:bg-gray-200"
                >
                  Settings
                </button>
              </div>
            </>
          )}
        </div>
        
        <footer className="py-3 px-4 bg-gray-100 text-gray-500 text-xs text-center border-t border-gray-200">
          <p className="m-0">Make your YouTube watching smarter!</p>
        </footer>
      </div>
    </AuthProvider>
  );
};

export default Popup; 