document.addEventListener('DOMContentLoaded', function () {
  const zoomToggle = document.getElementById('zoomToggle');
  const invertToggle = document.getElementById('invertToggle');
  const zoomSlider = document.getElementById('zoomSlider');
  const thresholdBrightnessSlider = document.getElementById('thresholdBrightnessSlider');
  const zoomSliderValue = document.querySelector('.zoom-slider-value');
  const thresholdBrightnessSliderValue = document.querySelector('.thresholdBrightnessSlider-slider-value');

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

  // Add event listeners to the toggle switches and sliders
  zoomToggle.addEventListener('change', handleZoomToggle);
  invertToggle.addEventListener('change', handleInvertToggle);
  zoomSlider.addEventListener('input', handleZoomSlider);
  thresholdBrightnessSlider.addEventListener('input', handleBrightnessSlider);

  // Set default invert status
  invertToggle.checked = isVideoInverted;
});
