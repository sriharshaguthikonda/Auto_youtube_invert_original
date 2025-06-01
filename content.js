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


function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function invertBackgroundLoop() {
  while (true) {
      //console.log('Adjusted Loop Interval:', loopInterval);
      invertVideoBackground();
      await sleep(loopInterval); // Add an additional delay after inverting the background
  }
}

// Call invertBackgroundLoop() to start the loop
invertBackgroundLoop();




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

           // Log newAverageColor and adjusted loopInterval
      //console.log('New Average Color:', brightness);
      //console.log('pixelsToSample:', pixelsToSample);
      //console.log('Adjusted Loop Interval:', loopInterval);
      //console.log('thresholdBrightness:', thresholdBrightness);

    video.style.filter = `invert(${brightness > thresholdBrightness ? '100%' : '0%'})`;
    
    loopInterval = calculateloopInterval(brightness)
         // Set a timeout to call invertVideoBackground() again after the specified loopInterval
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
