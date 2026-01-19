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
  const framesProcessedEl = document.getElementById('framesProcessed');
  const avgProcessingEl = document.getElementById('avgProcessing');

  // Default to invert the video
  let isVideoInverted = true;
  let currentZoomPercentage = 100;

  // Function to handle zoom toggle
  function handleZoomToggle() {
    const isZoomed = zoomToggle.checked;
    let zoomPercentage = isZoomed ? 150 : 100; // Default zoom percentage
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      chrome.tabs.sendMessage(tabs[0].id, { zoom: zoomPercentage });
    });
  }

  // Function to handle invert toggle
  function handleInvertToggle() {
    isVideoInverted = !isVideoInverted; // Toggle the invert status
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      chrome.tabs.sendMessage(tabs[0].id, { invert: isVideoInverted });
    });
  }

  // Function to handle zoom slider
  function handleZoomSlider() {
    let zoomPercentage = zoomSlider.value;
    zoomSliderValue.textContent = `${zoomPercentage}%`; // Update slider value display
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      chrome.tabs.sendMessage(tabs[0].id, { zoom: zoomPercentage });
    });
  }

  // Function to handle brightness slider
  function handleBrightnessSlider() {
    let thresholdBrightness = thresholdBrightnessSlider.value;
    thresholdBrightnessSliderValue.textContent = `${thresholdBrightness}`; // Update slider value display
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      chrome.tabs.sendMessage(tabs[0].id, { brightness: thresholdBrightness });
    });
  }

  // Function to update performance stats
  function updatePerformanceStats() {
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      chrome.tabs.sendMessage(tabs[0].id, { getPerformanceStats: true }, function (response) {
        if (response && response.performanceStats) {
          const stats = response.performanceStats;
          const hitRate = stats.bufferHits / (stats.bufferHits + stats.bufferMisses) * 100 || 0;
          
          bufferFillRateEl.textContent = `${response.bufferFillRate.toFixed(1)}%`;
          hitRateEl.textContent = `${hitRate.toFixed(1)}%`;
          framesProcessedEl.textContent = stats.framesProcessed;
          avgProcessingEl.textContent = `${stats.averageProcessingTime.toFixed(2)}ms`;
        }
      });
    });
  }

  // Function to log stats to console
  function logStatsToConsole() {
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      chrome.tabs.sendMessage(tabs[0].id, { logPerformanceStats: true });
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
