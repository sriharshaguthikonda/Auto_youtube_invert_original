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
let frameBuffer = [];
let preprocessingCanvas = null;
let preprocessingCtx = null;
let preprocessingInterval = null;
let currentVideoTime = 0;
let bufferDuration = 5000; // 5 seconds buffer
let frameRate = 30; // Assumed frame rate
let bufferFrameCount = (bufferDuration / 1000) * frameRate;
let animationFrameId = null;
let lastProcessedTime = 0;

// Performance monitoring variables
let performanceStats = {
  framesProcessed: 0,
  bufferHits: 0,
  bufferMisses: 0,
  averageProcessingTime: 0,
  lastFrameTime: 0,
  preprocessingActive: false
};


function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function initializePreprocessing() {
  if (!video) return;
  
  // Create preprocessing canvas with willReadFrequently optimization
  preprocessingCanvas = document.createElement('canvas');
  preprocessingCanvas.width = video.videoWidth;
  preprocessingCanvas.height = video.videoHeight;
  preprocessingCtx = preprocessingCanvas.getContext('2d', { willReadFrequently: true });
  
  // Initialize frame buffer
  frameBuffer = new Array(Math.ceil(bufferFrameCount)).fill(null);
  
  console.log('Preprocessing system initialized with willReadFrequently optimization');
}

function preprocessFrames() {
  if (!video || !preprocessingCanvas || video.paused || video.ended) return;
  
  const startTime = performance.now();
  performanceStats.preprocessingActive = true;
  
  const currentTime = video.currentTime;
  const targetTime = currentTime + (bufferDuration / 1000);
  
  // Preprocess frames up to 5 seconds ahead
  for (let timeOffset = 0; timeOffset <= bufferDuration / 1000; timeOffset += 1/frameRate) {
    const futureTime = currentTime + timeOffset;
    const bufferIndex = Math.floor(timeOffset * frameRate);
    
    if (bufferIndex < frameBuffer.length && (!frameBuffer[bufferIndex] || Math.abs(frameBuffer[bufferIndex].timestamp - futureTime) > 0.5)) {
      // Temporarily seek to future time for preprocessing
      const originalTime = video.currentTime;
      video.currentTime = futureTime;
      
      // Wait for seek to complete
      setTimeout(() => {
        if (video.readyState >= 2) { // HAVE_CURRENT_DATA
          preprocessingCtx.drawImage(video, 0, 0, preprocessingCanvas.width, preprocessingCanvas.height);
          const imageData = preprocessingCtx.getImageData(0, 0, preprocessingCanvas.width, preprocessingCanvas.height);
          const brightness = calculateFrameBrightness(imageData);
          
          frameBuffer[bufferIndex] = {
            timestamp: futureTime,
            brightness: brightness,
            shouldInvert: brightness > thresholdBrightness,
            processedAt: Date.now()
          };
          
          performanceStats.framesProcessed++;
        }
        
        // Restore original time
        video.currentTime = originalTime;
        
        // Update performance stats
        const processingTime = performance.now() - startTime;
        performanceStats.averageProcessingTime = 
          (performanceStats.averageProcessingTime + processingTime) / 2;
        performanceStats.preprocessingActive = false;
      }, 50);
      break; // Process one frame per interval to avoid blocking
    }
  }
}

function calculateFrameBrightness(imageData) {
  const data = imageData.data;
  let r = 0, g = 0, b = 0;
  const pixels = data.length / 4;
  
  // Sample pixels efficiently
  const sampleSize = Math.min(pixelsToSample, pixels);
  const step = Math.floor(pixels / sampleSize);
  
  for (let i = 0; i < pixels; i += step) {
    const pixelIndex = i * 4;
    r += data[pixelIndex];
    g += data[pixelIndex + 1];
    b += data[pixelIndex + 2];
  }
  
  r = Math.round(r / sampleSize);
  g = Math.round(g / sampleSize);
  b = Math.round(b / sampleSize);
  
  return Math.round(r + g + b);
}

function applyInversionFromBuffer() {
  if (!video || frameBuffer.length === 0) return;
  
  const currentTime = video.currentTime;
  const bufferIndex = Math.floor((currentTime % (bufferDuration / 1000)) * frameRate);
  
  if (bufferIndex >= 0 && bufferIndex < frameBuffer.length && frameBuffer[bufferIndex]) {
    const frame = frameBuffer[bufferIndex];
    
    // Check if this frame is still valid (not too old)
    const age = Date.now() - frame.processedAt;
    if (age < 10000) { // Valid for 10 seconds
      video.style.filter = `invert(${frame.shouldInvert ? '100%' : '0%'})`;
      
      // Update performance stats
      performanceStats.bufferHits++;
      performanceStats.lastFrameTime = currentTime;
      
      // Update loop interval based on brightness change
      if (lastProcessedTime > 0) {
        const timeDiff = currentTime - lastProcessedTime;
        const brightnessDiff = Math.abs(frame.brightness - (frameBuffer[bufferIndex - 1]?.brightness || frame.brightness));
        
        if (brightnessDiff > 20) {
          loopInterval = Math.max(100, Math.min(500, 1000 / timeDiff));
        }
      }
      
      lastProcessedTime = currentTime;
    } else {
      performanceStats.bufferMisses++;
    }
  } else {
    performanceStats.bufferMisses++;
  }
}

// Debug function to log performance stats
function logPerformanceStats() {
  console.log('=== Preprocessing Performance Stats ===');
  console.log('Frames Processed:', performanceStats.framesProcessed);
  console.log('Buffer Hits:', performanceStats.bufferHits);
  console.log('Buffer Misses:', performanceStats.bufferMisses);
  console.log('Hit Rate:', performanceStats.bufferHits / (performanceStats.bufferHits + performanceStats.bufferMisses) * 100 + '%');
  console.log('Avg Processing Time:', performanceStats.averageProcessingTime.toFixed(2) + 'ms');
  console.log('Preprocessing Active:', performanceStats.preprocessingActive);
  console.log('Buffer Fill Rate:', frameBuffer.filter(f => f !== null).length / frameBuffer.length * 100 + '%');
  console.log('=====================================');
}

function optimizedInversionLoop() {
  if (!video || video.paused || video.ended) {
    animationFrameId = requestAnimationFrame(optimizedInversionLoop);
    return;
  }
  
  // Apply inversion from preprocessed buffer
  applyInversionFromBuffer();
  
  // Continue preprocessing in background
  if (Math.random() < 0.1) { // Preprocess 10% of the time to avoid blocking
    preprocessFrames();
  }
  
  animationFrameId = requestAnimationFrame(optimizedInversionLoop);
}

// Start the optimized system
function startPreprocessingSystem() {
  if (animationFrameId) {
    cancelAnimationFrame(animationFrameId);
  }
  
  initializeVideo();
  if (video) {
    initializePreprocessing();
    optimizedInversionLoop();
    
    // Also run preprocessing interval for more thorough buffering
    if (preprocessingInterval) {
      clearInterval(preprocessingInterval);
    }
    preprocessingInterval = setInterval(preprocessFrames, 2000); // Preprocess every 2 seconds
  }
}

// Legacy function for compatibility
async function invertBackgroundLoop() {
  while (true) {
      await sleep(loopInterval);
  }
}

// Start the new preprocessing system instead of the old loop
startPreprocessingSystem();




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
      
      // Initialize preprocessing system when video is found
      if (!preprocessingCanvas) {
        initializePreprocessing();
        if (!animationFrameId) {
          optimizedInversionLoop();
        }
        if (!preprocessingInterval) {
          preprocessingInterval = setInterval(preprocessFrames, 2000);
        }
      }
      
      video.addEventListener('loadeddata', function() {
        console.log('Video loaded successfully');
        // Reinitialize preprocessing with correct video dimensions
        initializePreprocessing();
      });
      video.addEventListener('play', function() {
        console.log('Video started playing');
        // Start preprocessing when video plays
        if (!animationFrameId) {
          optimizedInversionLoop();
        }
      });
      video.addEventListener('pause', function() {
        console.log('Video paused');
        // Clear buffer when paused to save memory
        frameBuffer = new Array(Math.ceil(bufferFrameCount)).fill(null);
      });
      video.addEventListener('seeked', function() {
        console.log('Video seeked');
        // Clear buffer when seeking to ensure accuracy
        frameBuffer = new Array(Math.ceil(bufferFrameCount)).fill(null);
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

  // Legacy function - now just forwards to preprocessing system
  if (!preprocessingCanvas) {
    initializePreprocessing();
  }

  if (video.videoWidth > 200 && !video.paused && isVideoInverted === true) {
    // Use preprocessing system if available, fallback to direct processing
    if (frameBuffer.length > 0) {
      applyInversionFromBuffer();
    } else {
      // Fallback to original method
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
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
      video.style.filter = `invert(${brightness > thresholdBrightness ? '100%' : '0%'})`;
      loopInterval = calculateloopInterval(brightness);
    }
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

  if (message.getPerformanceStats !== undefined) {
    // Return performance statistics
    sendResponse({
      performanceStats: performanceStats,
      bufferFillRate: frameBuffer.filter(f => f !== null).length / frameBuffer.length * 100,
      systemActive: preprocessingCanvas !== null,
      currentLoopInterval: loopInterval
    });
  }

  if (message.logPerformanceStats !== undefined) {
    logPerformanceStats();
  }

  return true; // Keep message channel open for async response
});
