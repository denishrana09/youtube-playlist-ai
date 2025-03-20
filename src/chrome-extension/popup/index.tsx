import '../global.css';
import { useState, useEffect } from 'react';

export const Popup = () => {
  const [count, setCount] = useState(0);

  // Load the counter value from storage when the component mounts
  useEffect(() => {
    chrome.storage.sync.get(['counter'], (result) => {
      if (result.counter !== undefined) {
        setCount(result.counter);
      }
    });
  }, []);

  const increment = () => {
    const newCount = count + 1;
    setCount(newCount);
    // Save the new counter value to storage
    chrome.storage.sync.set({ counter: newCount });
  };

  const decrement = () => {
    const newCount = count - 1;
    setCount(newCount);
    // Save the new counter value to storage
    chrome.storage.sync.set({ counter: newCount });
  };

  const reset = () => {
    setCount(0);
    // Save the new counter value to storage
    chrome.storage.sync.set({ counter: 0 });
  };

  return (
    <div className="text-5xl p-10 font-extrabold">
      <div>This is DR popup.</div>
      <div className="mt-4">
        <div className="text-3xl mb-2">Counter: {count}</div>
        <div className="flex gap-2">
          <button 
            onClick={increment}
            className="bg-blue-500 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded"
          >
            Increment
          </button>
          <button 
            onClick={decrement}
            className="bg-red-500 hover:bg-red-700 text-white font-bold py-2 px-4 rounded"
          >
            Decrement
          </button>
          <button 
            onClick={reset}
            className="bg-gray-500 hover:bg-gray-700 text-white font-bold py-2 px-4 rounded"
          >
            Reset
          </button>
        </div>
      </div>
    </div>
  );
};
