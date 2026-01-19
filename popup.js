document.addEventListener('DOMContentLoaded', function () {
  const zoomToggle = document.getElementById('zoomToggle');
  const invertToggle = document.getElementById('invertToggle');
  const zoomSlider = document.getElementById('zoomSlider');
  const thresholdBrightnessSlider = document.getElementById('thresholdBrightnessSlider');
  const zoomSliderValue = document.querySelector('.zoom-slider-value');
  const thresholdBrightnessSliderValue = document.querySelector('.thresholdBrightnessSlider-slider-value');
  
  // Performance stats elements
  const refreshStatsBtn = document.getElementById('refreshStats');
  const logStatsBtn = document.getElementById('logStats');
  const bufferFillRateEl = document.getElementById('bufferFillRate');
  const hitRateEl = document.getElementById('hitRate');
  const framesBufferedEl = document.getElementById('framesBuffered');
  const gpuStatusEl = document.getElementById('gpuStatus');
  const gpuFramesEl = document.getElementById('gpuFrames');
  const gpuTimeEl = document.getElementById('gpuTime');
  const avgProcessingEl = document.getElementById('avgProcessing');
  
  // Connection status elements
  const statusIndicator = document.getElementById('statusIndicator');
  const statusText = document.getElementById('statusText');

  // Default to invert the video
  let isVideoInverted = true;
  let currentZoomPercentage = 100;

  // Function to handle zoom toggle
  function handleZoomToggle() {
    const isZoomed = zoomToggle.checked;
    let zoomPercentage = isZoomed ? 150 : 100; // Default zoom percentage
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      if (chrome.runtime.lastError) {
        console.log('Chrome runtime error:', chrome.runtime.lastError);
        return;
      }
      
      if (!tabs[0]) {
        console.log('No active tab found');
        return;
      }
      
      chrome.tabs.sendMessage(tabs[0].id, { zoom: zoomPercentage }, function (response) {
        if (chrome.runtime.lastError) {
          console.log('Could not send zoom message:', chrome.runtime.lastError.message);
        }
      });
    });
  }

  // Function to handle invert toggle
  function handleInvertToggle() {
    isVideoInverted = !isVideoInverted; // Toggle the invert status
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      if (chrome.runtime.lastError) {
        console.log('Chrome runtime error:', chrome.runtime.lastError);
        return;
      }
      
      if (!tabs[0]) {
        console.log('No active tab found');
        return;
      }
      
      chrome.tabs.sendMessage(tabs[0].id, { invert: isVideoInverted }, function (response) {
        if (chrome.runtime.lastError) {
          console.log('Could not send invert message:', chrome.runtime.lastError.message);
        }
      });
    });
  }

  // Function to handle zoom slider
  function handleZoomSlider() {
    let zoomPercentage = zoomSlider.value;
    zoomSliderValue.textContent = `${zoomPercentage}%`; // Update slider value display
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      if (chrome.runtime.lastError) {
        console.log('Chrome runtime error:', chrome.runtime.lastError);
        return;
      }
      
      if (!tabs[0]) {
        console.log('No active tab found');
        return;
      }
      
      chrome.tabs.sendMessage(tabs[0].id, { zoom: zoomPercentage }, function (response) {
        if (chrome.runtime.lastError) {
          console.log('Could not send zoom slider message:', chrome.runtime.lastError.message);
        }
      });
    });
  }

  // Function to handle brightness slider
  function handleBrightnessSlider() {
    let thresholdBrightness = thresholdBrightnessSlider.value;
    thresholdBrightnessSliderValue.textContent = `${thresholdBrightness}`; // Update slider value display
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      if (chrome.runtime.lastError) {
        console.log('Chrome runtime error:', chrome.runtime.lastError);
        return;
      }
      
      if (!tabs[0]) {
        console.log('No active tab found');
        return;
      }
      
      chrome.tabs.sendMessage(tabs[0].id, { brightness: thresholdBrightness }, function (response) {
        if (chrome.runtime.lastError) {
          console.log('Could not send brightness message:', chrome.runtime.lastError.message);
        }
      });
    });
  }

  // Function to update performance stats
  function updatePerformanceStats() {
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      if (chrome.runtime.lastError) {
        console.log('Chrome runtime error:', chrome.runtime.lastError);
        updateConnectionStatus(false, 'Runtime error');
        return;
      }
      
      if (!tabs[0]) {
        console.log('No active tab found');
        updateConnectionStatus(false, 'No active tab');
        return;
      }
      
      chrome.tabs.sendMessage(tabs[0].id, { getPerformanceStats: true }, function (response) {
        if (chrome.runtime.lastError) {
          // Handle case where content script is not injected or tab doesn't have video
          console.log('Could not connect to content script:', chrome.runtime.lastError.message);
          updateConnectionStatus(false, 'No video detected');
          // Reset stats to show no connection
          bufferFillRateEl.textContent = 'N/A';
          hitRateEl.textContent = 'N/A';
          framesBufferedEl.textContent = 'N/A';
          gpuStatusEl.textContent = 'N/A';
          gpuFramesEl.textContent = 'N/A';
          gpuTimeEl.textContent = 'N/A';
          avgProcessingEl.textContent = 'N/A';
          return;
        }
        
        if (response && response.performanceStats) {
          updateConnectionStatus(true, 'Connected');
          const stats = response.performanceStats;
          const hitRate = (stats.bufferHits / (stats.bufferHits + stats.bufferMisses) * 100) || 0;
          
          bufferFillRateEl.textContent = `${(response.bufferFillRate || 0).toFixed(1)}%`;
          hitRateEl.textContent = `${hitRate.toFixed(1)}%`;
          framesBufferedEl.textContent = stats.bufferStats?.framesBuffered || 0;
          gpuStatusEl.textContent = stats.gpuStats?.gpuEnabled ? 'Active' : 'CPU Only';
          gpuFramesEl.textContent = stats.gpuStats?.gpuFrameCount || 0;
          gpuTimeEl.textContent = `${(stats.gpuStats?.gpuProcessingTime || 0).toFixed(2)}ms`;
          avgProcessingEl.textContent = `${(stats.averageProcessingTime || 0).toFixed(2)}ms`;
        } else {
          updateConnectionStatus(false, 'No response');
        }
      });
    });
  }

  // Function to update connection status
  function updateConnectionStatus(connected, message) {
    if (connected) {
      statusIndicator.className = 'status-indicator connected';
      statusText.textContent = message;
    } else {
      statusIndicator.className = 'status-indicator disconnected';
      statusText.textContent = message;
    }
  }

  // Function to log stats to console
  function logStatsToConsole() {
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      if (chrome.runtime.lastError) {
        console.log('Chrome runtime error:', chrome.runtime.lastError);
        return;
      }
      
      if (!tabs[0]) {
        console.log('No active tab found');
        return;
      }
      
      chrome.tabs.sendMessage(tabs[0].id, { logPerformanceStats: true }, function (response) {
        if (chrome.runtime.lastError) {
          console.log('Could not connect to content script for logging:', chrome.runtime.lastError.message);
        }
      });
    });
  }

  // Add event listeners to the toggle switches and sliders
  zoomToggle.addEventListener('change', handleZoomToggle);
  invertToggle.addEventListener('change', handleInvertToggle);
  zoomSlider.addEventListener('input', handleZoomSlider);
  thresholdBrightnessSlider.addEventListener('input', handleBrightnessSlider);
  
  // Performance stats event listeners
  refreshStatsBtn.addEventListener('click', updatePerformanceStats);
  logStatsBtn.addEventListener('click', logStatsToConsole);

  // Set default invert status
  invertToggle.checked = isVideoInverted;
  
  // Auto-update performance stats every 2 seconds
  setInterval(updatePerformanceStats, 2000);
  
  // Initial stats update
  setTimeout(updatePerformanceStats, 500);
});
