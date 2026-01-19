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

// Adaptive preprocessing variables
let coarseSamplingInterval = 500; // Start with 500ms for coarse sampling
let fineSamplingInterval = 50; // 50ms for fine sampling when detecting changes
let isFineSampling = false;
let lastBrightness = 0;
let brightnessChangeThreshold = 30; // Significant change threshold
let fineSamplingDuration = 2000; // Fine sample for 2 seconds after detecting change
let fineSamplingStartTime = 0;
let lastInversionTime = 0;
let inversionCooldown = 1000; // Wait 1 second between inversions to avoid flickering

// Future frame preprocessing variables
let preprocessingCanvas = null;
let preprocessingCtx = null;
let preprocessingInterval = null;
let bufferDuration = 5000; // 5 seconds buffer
let frameRate = 30; // Assumed frame rate
let futureFrameBuffer = []; // Stores preprocessed future frames
let currentVideoTime = 0;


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
  
  // Initialize future frame buffer
  const bufferFrameCount = Math.ceil((bufferDuration / 1000) * frameRate);
  futureFrameBuffer = new Array(bufferFrameCount).fill(null);
  
  console.log('Future frame preprocessing system initialized');
}

function preprocessFutureFrames() {
  if (!video || !preprocessingCanvas || video.paused || video.ended) return;
  
  const currentTime = video.currentTime;
  const targetTime = currentTime + (bufferDuration / 1000);
  
  // Determine sampling mode based on recent changes
  const samplingInterval = isFineSampling ? fineSamplingInterval : coarseSamplingInterval;
  const timeStep = samplingInterval / 1000; // Convert to seconds
  
  // Preprocess frames up to 5 seconds ahead
  for (let futureTime = currentTime + timeStep; futureTime <= targetTime; futureTime += timeStep) {
    const bufferIndex = Math.floor((futureTime - currentTime) / timeStep);
    
    if (bufferIndex >= 0 && bufferIndex < futureFrameBuffer.length) {
      const existingFrame = futureFrameBuffer[bufferIndex];
      
      // Only process if frame doesn't exist or is outdated
      if (!existingFrame || Math.abs(existingFrame.timestamp - futureTime) > 0.1) {
        // Temporarily seek to future time for preprocessing
        const originalTime = video.currentTime;
        video.currentTime = futureTime;
        
        // Wait for seek to complete
        setTimeout(() => {
          if (video.readyState >= 2) { // HAVE_CURRENT_DATA
            const brightness = calculateFrameBrightness(video, preprocessingCtx, preprocessingCanvas);
            const shouldInvert = brightness > thresholdBrightness;
            
            futureFrameBuffer[bufferIndex] = {
              timestamp: futureTime,
              brightness: brightness,
              shouldInvert: shouldInvert,
              processedAt: Date.now(),
              samplingMode: isFineSampling ? 'fine' : 'coarse'
            };
            
            console.log(`Preprocessed frame at ${futureTime.toFixed(2)}s: brightness=${brightness}, invert=${shouldInvert}`);
          }
          
          // Restore original time
          video.currentTime = originalTime;
        }, 50);
        break; // Process one frame per interval to avoid blocking
      }
    }
  }
}

function applyInversionFromFutureBuffer() {
  if (!video || futureFrameBuffer.length === 0) return;
  
  const currentTime = video.currentTime;
  const samplingInterval = isFineSampling ? fineSamplingInterval : coarseSamplingInterval;
  const timeStep = samplingInterval / 1000;
  
  // Find the preprocessed frame closest to current time
  let closestFrame = null;
  let closestIndex = -1;
  
  for (let i = 0; i < futureFrameBuffer.length; i++) {
    const frame = futureFrameBuffer[i];
    if (frame && Math.abs(frame.timestamp - currentTime) < timeStep) {
      if (!closestFrame || Math.abs(frame.timestamp - currentTime) < Math.abs(closestFrame.timestamp - currentTime)) {
        closestFrame = frame;
        closestIndex = i;
      }
    }
  }
  
  if (closestFrame) {
    const now = Date.now();
    
    // Check if this frame is still valid (not too old)
    const age = now - closestFrame.processedAt;
    if (age < 10000) { // Valid for 10 seconds
      
      // Check if enough time has passed since last inversion
      if ((now - lastInversionTime) > inversionCooldown) {
        // Apply inversion at the exact preprocessed moment
        video.style.filter = `invert(${closestFrame.shouldInvert ? '100%' : '0%'})`;
        lastInversionTime = now;
        
        console.log(`Applied preprocessed inversion at ${currentTime.toFixed(2)}s (target was ${closestFrame.timestamp.toFixed(2)}s), brightness: ${closestFrame.brightness}`);
        
        // Update brightness tracking
        const brightnessChange = Math.abs(closestFrame.brightness - lastBrightness);
        lastBrightness = closestFrame.brightness;
        
        // Trigger fine sampling if significant change detected
        if (brightnessChange > brightnessChangeThreshold && !isFineSampling) {
          isFineSampling = true;
          fineSamplingStartTime = now;
          console.log('Significant change detected in future frame, entering fine sampling mode');
        }
      }
    }
  }
}

function calculateFrameBrightness(video, ctx, canvas) {
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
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

function adaptivePreprocessingLoop() {
  if (!video || video.paused || video.ended) {
    setTimeout(adaptivePreprocessingLoop, coarseSamplingInterval);
    return;
  }

  // Initialize preprocessing if not done
  if (!preprocessingCanvas) {
    initializePreprocessing();
  }

  // Check if we should exit fine sampling mode
  const now = Date.now();
  if (isFineSampling && (now - fineSamplingStartTime) > fineSamplingDuration) {
    isFineSampling = false;
    console.log('Exiting fine sampling mode, returning to coarse preprocessing');
  }

  // Apply inversion from preprocessed future frames
  applyInversionFromFutureBuffer();
  
  // Continue preprocessing future frames in background
  preprocessFutureFrames();
  
  // Schedule next cycle with appropriate interval
  const nextInterval = isFineSampling ? fineSamplingInterval : coarseSamplingInterval;
  setTimeout(adaptivePreprocessingLoop, nextInterval);
}

// Legacy function for compatibility
async function invertBackgroundLoop() {
  while (true) {
    invertVideoBackground();
    await sleep(loopInterval);
  }
}

// Start the adaptive preprocessing system
adaptivePreprocessingLoop();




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
    // Use the working original method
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
    // Return adaptive preprocessing statistics
    const bufferFillRate = futureFrameBuffer.filter(f => f !== null).length / futureFrameBuffer.length * 100;
    
    sendResponse({
      isFineSampling: isFineSampling,
      currentInterval: isFineSampling ? fineSamplingInterval : coarseSamplingInterval,
      lastBrightness: lastBrightness,
      brightnessChangeThreshold: brightnessChangeThreshold,
      lastInversionTime: lastInversionTime,
      systemActive: video !== null,
      pastColorsCount: pastColors.length,
      bufferFillRate: bufferFillRate,
      bufferFrameCount: futureFrameBuffer.length,
      preprocessingActive: preprocessingCanvas !== null
    });
  }

  if (message.logPerformanceStats !== undefined) {
    const bufferFillRate = futureFrameBuffer.filter(f => f !== null).length / futureFrameBuffer.length * 100;
    console.log('=== Adaptive Preprocessing Stats ===');
    console.log('Fine Sampling Mode:', isFineSampling);
    console.log('Current Interval:', (isFineSampling ? fineSamplingInterval : coarseSamplingInterval) + 'ms');
    console.log('Last Brightness:', lastBrightness);
    console.log('Brightness Change Threshold:', brightnessChangeThreshold);
    console.log('Last Inversion Time:', new Date(lastInversionTime).toLocaleTimeString());
    console.log('System Active:', video !== null);
    console.log('Past Colors Count:', pastColors.length);
    console.log('Buffer Fill Rate:', bufferFillRate.toFixed(1) + '%');
    console.log('Buffer Frame Count:', futureFrameBuffer.length);
    console.log('Preprocessing Active:', preprocessingCanvas !== null);
    console.log('=====================================');
  }

  return true; // Keep message channel open for async response
});
