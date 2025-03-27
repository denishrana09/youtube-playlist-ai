import { useState, useEffect } from 'react';
import { ChannelInfo } from '../oauth';

interface ChannelSelectorProps {
  onChannelSelected?: () => void;
}

const ChannelSelector = ({ onChannelSelected }: ChannelSelectorProps) => {
  const [channels, setChannels] = useState<ChannelInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  useEffect(() => {
    // Get available channels from storage
    chrome.storage.local.get("availableChannels", (result) => {
      if (result.availableChannels) {
        setChannels(result.availableChannels);
      }
      setLoading(false);
    });
  }, []);
  
  const handleChannelSelect = (channelId: string) => {
    setLoading(true);
    
    chrome.runtime.sendMessage(
      { action: "selectChannel", channelId },
      (response) => {
        setLoading(false);
        if (!response.success) {
          setError(response.error || "Failed to select channel");
        } else {
          // Call the callback if provided
          if (onChannelSelected) {
            onChannelSelected();
          }
        }
      }
    );
  };
  
  if (loading) {
    return <div className="p-4 text-center">Loading channels...</div>;
  }
  
  if (channels.length === 0) {
    return <div className="p-4 text-center">No channels found. Please login first.</div>;
  }
  
  return (
    <div className="p-4">
      <h2 className="text-lg font-semibold mb-4 text-center">Select a YouTube Channel</h2>
      
      {error && (
        <div className="bg-red-100 border border-red-400 text-red-700 p-2 mb-4 rounded">
          {error}
        </div>
      )}
      
      <ul className="space-y-2">
        {channels.map(channel => (
          <li 
            key={channel.id} 
            className="flex items-center p-2 border rounded hover:bg-gray-100 cursor-pointer"
            onClick={() => handleChannelSelect(channel.id)}
          >
            {channel.thumbnailUrl && (
              <img 
                src={channel.thumbnailUrl} 
                alt={channel.title} 
                className="w-8 h-8 rounded-full mr-2" 
              />
            )}
            <span>{channel.title}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};

export default ChannelSelector; 