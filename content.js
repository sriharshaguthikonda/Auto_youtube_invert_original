let isVideoInverted = true;
let currentZoomPercentage = 100;
let video;
let searchStartTime = null;
const MAX_SEARCH_TIME = 15000; // 15 seconds in milliseconds
let searchTimeout = false;

let pastColors = [];
const maxPastColors = 10; // Number of past averageColor values to store

let pixelsToSample = 500;
let loopInterval = 500;
let thresholdBrightness = 450;

// Preprocessing system variables
let preprocessedInversionState = null;
let preprocessingBuffer = [];
let maxPreprocessingBuffer = 5;
let preprocessingInterval = 200; // Check every 200ms for preprocessing
let predictionWindowMs = 1500; // Predict 1.5 seconds ahead


function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Preprocessing functions
function analyzeBrightnessTrend() {
  if (pastColors.length < 3) return null;
  
  const recent = pastColors.slice(-3);
  const trend = recent[2] - recent[0];
  const avgChange = trend / 2;
  
  // Predict brightness in predictionWindowMs based on current trend
  const predictedBrightness = recent[2] + (avgChange * (predictionWindowMs / loopInterval));
  
  return {
    current: recent[2],
    predicted: Math.max(0, Math.min(765, predictedBrightness)), // Clamp to valid range
    trend: avgChange,
    confidence: Math.min(1, Math.abs(avgChange) / 50) // Confidence based on change magnitude
  };
}

function updatePreprocessingBuffer() {
  const analysis = analyzeBrightnessTrend();
  if (!analysis) return;
  
  const shouldInvert = analysis.predicted > thresholdBrightness;
  const timestamp = Date.now() + predictionWindowMs;
  
  // Add to preprocessing buffer
  preprocessingBuffer.push({
    shouldInvert: shouldInvert,
    timestamp: timestamp,
    confidence: analysis.confidence,
    currentBrightness: analysis.current,
    predictedBrightness: analysis.predicted
  });
  
  // Keep buffer size manageable
  if (preprocessingBuffer.length > maxPreprocessingBuffer) {
    preprocessingBuffer.shift();
  }
  
  // Set preprocessed state if confidence is high
  if (analysis.confidence > 0.3) {
    preprocessedInversionState = shouldInvert;
  }
}

function applyPreprocessedInversion() {
  if (!video || preprocessedInversionState === null) return;
  
  const now = Date.now();
  const upcomingChanges = preprocessingBuffer.filter(change => 
    Math.abs(change.timestamp - now) < 100 && change.confidence > 0.3
  );
  
  if (upcomingChanges.length > 0) {
    const nextChange = upcomingChanges[0];
    video.style.filter = `invert(${nextChange.shouldInvert ? '100%' : '0%'})`;
    
    console.log(`Applied preprocessed inversion: ${nextChange.shouldInvert ? '100%' : '0%'} (confidence: ${nextChange.confidence.toFixed(2)})`);
    
    // Remove applied changes from buffer
    preprocessingBuffer = preprocessingBuffer.filter(change => 
      Math.abs(change.timestamp - now) >= 100
    );
  }
}

async function preprocessingLoop() {
  while (true) {
    updatePreprocessingBuffer();
    applyPreprocessedInversion();
    await sleep(preprocessingInterval);
  }
}

async function invertBackgroundLoop() {
  while (true) {
      //console.log('Adjusted Loop Interval:', loopInterval);
      invertVideoBackground();
      await sleep(loopInterval); // Add an additional delay after inverting the background
  }
}

// Call both loops to start the system
invertBackgroundLoop();
preprocessingLoop();




function findVideoElement() {
  // Try to find video element by class name first
  const videoPlayer = document.querySelector('.html5-video-player video');
  if (videoPlayer) return videoPlayer;
  
  // If not found, try regular video tag
  return document.getElementsByTagName('video')[0];
}

function initializeVideo() {
  if (!video && !searchTimeout) {
    // Set search start time if not set
    if (!searchStartTime) {
      searchStartTime = Date.now();
    }
    
    // Check if we've exceeded the search timeout
    if (Date.now() - searchStartTime > MAX_SEARCH_TIME) {
      console.log('Video search timed out after 15 seconds');
      searchTimeout = true;
      return;
    }
    
    video = findVideoElement();
    if (video) {
      console.log('Video element found');
      video.addEventListener('loadeddata', function() {
        console.log('Video loaded successfully');
      });
      video.addEventListener('play', function() {
        console.log('Video started playing');
      });
      video.addEventListener('pause', function() {
        console.log('Video paused');
      });
    } else {
      console.log('Video element not found, will retry...');
    }
  }
}

function invertVideoBackground() {
  initializeVideo();

  if (!video) {
    console.log('No video element found');
    return;
  }

  if (video.videoWidth > 200 && !video.paused && isVideoInverted === true) {

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imageData.data;
    let r = 0;
    let g = 0;
    let b = 0;
  
    const pixels = data.length / 4;
    const sampledPixelIndices = new Set();
    while (sampledPixelIndices.size < pixelsToSample) {
        sampledPixelIndices.add(Math.floor(Math.random() * pixels));
    }
    for (const index of sampledPixelIndices) {
        const pixelIndex = index * 4;
        r += data[pixelIndex];
        g += data[pixelIndex + 1];
        b += data[pixelIndex + 2];
    }
    r = Math.round(r / pixelsToSample);
    g = Math.round(g / pixelsToSample);
    b = Math.round(b / pixelsToSample);

    const brightness = Math.round((r + g + b));

    // Only apply inversion if preprocessing hasn't already handled it
    const now = Date.now();
    const upcomingPreprocessedChanges = preprocessingBuffer.filter(change => 
      Math.abs(change.timestamp - now) < 200 && change.confidence > 0.3
    );
    
    if (upcomingPreprocessedChanges.length === 0) {
      // No preprocessed change imminent, use current frame logic
      video.style.filter = `invert(${brightness > thresholdBrightness ? '100%' : '0%'})`;
    }
    
    loopInterval = calculateloopInterval(brightness);
  }

  else if (isVideoInverted === false && video.style.filter == 'invert(100%)') {
    console.log(!isVideoInverted);
    video = document.getElementsByTagName('video')[0];
    video.style.filter = 'invert(0%)'; // or 'invert(0%)'
  }
}


function calculateAverage(pastColors) {
  if (pastColors.length === 0) {
      return 0; // Return 0 if the array is empty to avoid division by zero
  }

  const sum = pastColors.reduce((total, currentValue) => total + currentValue, 0);
  const average = sum / pastColors.length;

  return average;
}


function calculateloopInterval(brightness){

  
    // Store the current averageColor in pastColors array
    pastColors.push(brightness);
    if (pastColors.length > maxPastColors) {
        pastColors.shift(); // Remove the oldest color if the array size exceeds maxPastColors
    }

    averageColor = calculateAverage(pastColors);

    const newAverageColor = brightness;

    // Calculate the difference between the most recent averageColor and newAverageColor
    const colorDifference = Math.abs(averageColor - newAverageColor);

    if (colorDifference > 20 && colorDifference < 220) {
      // If the difference is significant, reduce the loop interval (minimum 1000ms)
      loopInterval = Math.max(1000, Math.round(loopInterval - colorDifference * 5));
      pixelsToSample = Math.min(750, Math.round(pixelsToSample + (colorDifference/2)));
    }
    else if (colorDifference > 220 && colorDifference < 320) {
      // If the difference is significant, reduce the loop interval (minimum 500ms)
      loopInterval = 500;
      pixelsToSample = Math.min(750, Math.round(pixelsToSample + colorDifference));
       }
    else if (colorDifference > 320 ) {
      // If the difference is significant, reduce the loop interval (minimum 1000ms)
      loopInterval = 500;
      pixelsToSample = 1000;
     }
    else if (colorDifference < 20) {
        // If the difference is small, increase the loop interval (maximum 5000ms)
        loopInterval = Math.min(2500, loopInterval + 500);
        pixelsToSample = Math.max(200, Math.round(pixelsToSample - colorDifference));
    }
  // Log newAverageColor and adjusted loopInterval
  //console.log('New Average Color:', newAverageColor);
  //console.log('Adjusted Loop Interval:', loopInterval);

  return loopInterval;


}

/*
function invertBackgroundLoop(loopInterval) {
  //console.log('Adjusted Loop Interval from inside invertbackgroundloop:', loopInterval);
  setInterval(() => {
      invertVideoBackground();
  }, loopInterval);
}

*/






/*
.########..#######...#######..##.....##
......##..##.....##.##.....##.###...###
.....##...##.....##.##.....##.####.####
....##....##.....##.##.....##.##.###.##
...##.....##.....##.##.....##.##.....##
..##......##.....##.##.....##.##.....##
.########..#######...#######..##.....##

*/

function zoomVideo(zoomPercentage) {
  video = document.getElementsByTagName('video')[0];
  video.style.transform = `scale(${zoomPercentage / 100})`;
}








/*
########  ##     ## ######## ########  #######  ##    ##       ##     ##  ######   ######    ######  
##     ## ##     ##    ##       ##    ##     ## ###   ##       ###   ### ##    ## ##    ##  ##    ## 
##     ## ##     ##    ##       ##    ##     ## ####  ##       #### #### ##       ##        ##       
########  ##     ##    ##       ##    ##     ## ## ## ##       ## ### ##  ######  ##   ####  ######  
##     ## ##     ##    ##       ##    ##     ## ##  ####       ##     ##       ## ##    ##        ## 
##     ## ##     ##    ##       ##    ##     ## ##   ###       ##     ## ##    ## ##    ##  ##    ## 
########   #######     ##       ##     #######  ##    ##       ##     ##  ######   ######    ######  
*/



chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
  if (message.zoom !== undefined) {
    currentZoomPercentage = message.zoom;
    zoomVideo(currentZoomPercentage);
  }

  if (message.invert !== undefined) {
    isVideoInverted = message.invert;
    console.log(message.invert);    
    video.style.filter = 'none';
  }

  if (message.brightness !== undefined) {
    thresholdBrightness = parseInt(message.brightness); // Ensure it's parsed as an integer
    console.log('Updated thresholdBrightness:', thresholdBrightness);

  }

});
