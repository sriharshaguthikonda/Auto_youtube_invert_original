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

// Adaptive sampling variables
let coarseSamplingInterval = 500; // Start with 500ms for coarse sampling
let fineSamplingInterval = 50; // 50ms for fine sampling when detecting changes
let isFineSampling = false;
let lastBrightness = 0;
let brightnessChangeThreshold = 30; // Significant change threshold
let fineSamplingDuration = 2000; // Fine sample for 2 seconds after detecting change
let fineSamplingStartTime = 0;
let lastInversionTime = 0;
let inversionCooldown = 1000; // Wait 1 second between inversions to avoid flickering


function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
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

function adaptiveInversionLoop() {
  if (!video || video.paused || video.ended) {
    setTimeout(adaptiveInversionLoop, coarseSamplingInterval);
    return;
  }

  // Create canvas for frame analysis
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  const currentBrightness = calculateFrameBrightness(video, ctx, canvas);
  const brightnessChange = Math.abs(currentBrightness - lastBrightness);
  
  // Check if we should be in fine sampling mode
  const now = Date.now();
  if (isFineSampling && (now - fineSamplingStartTime) > fineSamplingDuration) {
    // Exit fine sampling mode
    isFineSampling = false;
    console.log('Exiting fine sampling mode');
  }
  
  // Detect significant brightness change
  if (brightnessChange > brightnessChangeThreshold) {
    if (!isFineSampling) {
      // Enter fine sampling mode
      isFineSampling = true;
      fineSamplingStartTime = now;
      console.log('Significant brightness change detected, entering fine sampling mode');
    }
    
    // In fine sampling mode, check for exact inversion point
    const shouldInvert = currentBrightness > thresholdBrightness;
    const currentTime = video.currentTime;
    
    // Check if enough time has passed since last inversion
    if ((now - lastInversionTime) > inversionCooldown) {
      // Apply inversion at the exact moment
      video.style.filter = `invert(${shouldInvert ? '100%' : '0%'})`;
      lastInversionTime = now;
      
      console.log(`Inversion applied at ${currentTime.toFixed(2)}s, brightness: ${currentBrightness}, should invert: ${shouldInvert}`);
      
      // Update loop interval based on change magnitude
      if (brightnessChange > 100) {
        loopInterval = Math.max(100, coarseSamplingInterval - 200); // Speed up for large changes
      } else {
        loopInterval = coarseSamplingInterval; // Normal speed
      }
    }
  } else if (!isFineSampling) {
    // Coarse sampling mode - just update normally
    const shouldInvert = currentBrightness > thresholdBrightness;
    video.style.filter = `invert(${shouldInvert ? '100%' : '0%'})`;
    
    // Gradually increase interval if no changes detected
    loopInterval = Math.min(1000, loopInterval + 50);
  }
  
  lastBrightness = currentBrightness;
  
  // Store in past colors for adaptive behavior
  pastColors.push(currentBrightness);
  if (pastColors.length > maxPastColors) {
    pastColors.shift();
  }
  
  // Schedule next sample with appropriate interval
  const nextInterval = isFineSampling ? fineSamplingInterval : loopInterval;
  setTimeout(adaptiveInversionLoop, nextInterval);
}

// Legacy function for compatibility
async function invertBackgroundLoop() {
  while (true) {
    invertVideoBackground();
    await sleep(loopInterval);
  }
}

// Start the adaptive sampling system
adaptiveInversionLoop();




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
    // Return adaptive sampling statistics
    sendResponse({
      isFineSampling: isFineSampling,
      currentInterval: isFineSampling ? fineSamplingInterval : loopInterval,
      lastBrightness: lastBrightness,
      brightnessChangeThreshold: brightnessChangeThreshold,
      lastInversionTime: lastInversionTime,
      systemActive: video !== null,
      pastColorsCount: pastColors.length
    });
  }

  if (message.logPerformanceStats !== undefined) {
    console.log('=== Adaptive Sampling Stats ===');
    console.log('Fine Sampling Mode:', isFineSampling);
    console.log('Current Interval:', isFineSampling ? fineSamplingInterval : loopInterval + 'ms');
    console.log('Last Brightness:', lastBrightness);
    console.log('Brightness Change Threshold:', brightnessChangeThreshold);
    console.log('Last Inversion Time:', new Date(lastInversionTime).toLocaleTimeString());
    console.log('System Active:', video !== null);
    console.log('Past Colors Count:', pastColors.length);
    console.log('===============================');
  }

  return true; // Keep message channel open for async response
});
