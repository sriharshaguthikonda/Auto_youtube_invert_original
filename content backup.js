let isVideoInverted = true;
let currentZoomPercentage = 100;
let video;
let pastColors = [];
const maxPastColors = 10; // Number of past averageColor values to store

let brightness = 400;

let pixelsToSample = 500;
let loopInterval = 2000;

function startInversionLoop(video, loopInterval, pixelsToSample) {
  console.log('startInversionLoop.');
  setInterval(() => {
    let { loopInterval: newLoopInterval, pixelsToSample: newPixelsToSample } = invertVideoBackground(video, loopInterval, pixelsToSample);
    // Adjust the interval and pixels to sample based on the new values
    loopInterval = newLoopInterval; // Update the global loopInterval with the new value
    pixelsToSample = newPixelsToSample; // Update the global pixelsToSample with the new value
  }, loopInterval); // Adjust the interval as needed
}

function invertVideoBackground(video, loopInterval, pixelsToSample) {
  video = document.getElementsByTagName('video')[0];
  console.log('Video found.');
  console.log(video.videoWidth);
  console.log(video.videoHeight);
  console.log(video.height);

  if (video.videoWidth > 200 && !video.paused && isVideoInverted === true) {
    console.log(isVideoInverted);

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

    console.log('r,g,b', r, g, b);

    r = Math.round(r / pixelsToSample);
    g = Math.round(g / pixelsToSample);
    b = Math.round(b / pixelsToSample);

    const brightness = Math.round(r + g + b);

    console.log('brightness:', brightness);
    console.log('pixelsToSample:', pixelsToSample);
    console.log('Adjusted Loop Interval:', loopInterval);

    video.style.filter = `invert(${brightness > 470 ? '100%' : '0%'})`;

    let { loopInterval: newLoopInterval, pixelsToSample: newPixelsToSample } = calculateLoopAndPixels(
      brightness,
      loopInterval,
      pixelsToSample
    );

    // Set a timeout to call invertVideoBackground() again after the specified loopInterval
    
  } else if (isVideoInverted === false && video.style.filter == 'invert(100%)') {
    console.log(!isVideoInverted);
    video = document.getElementsByTagName('video')[0];
    video.style.filter = 'invert(0%)'; // or 'invert(0%)'
  }

  return { loopInterval, pixelsToSample };
}





function calculateLoopAndPixels(brightness, loopInterval, pixelsToSample) {
  // Store the current averageColor in pastColors array
  pastColors.push(brightness);
  if (pastColors.length > maxPastColors) {
    pastColors.shift(); // Remove the oldest color if the array size exceeds maxPastColors
  }

  averageColor = calculateAverage(pastColors);

  const newAverageColor = brightness;

  // Calculate the difference between the most recent averageColor and newAverageColor
  const colorDifference = Math.abs(averageColor - newAverageColor);

  let newLoopInterval, newPixelsToSample;

  if (colorDifference > 20 && colorDifference < 220) {
    // If the difference is significant, reduce the loop interval (minimum 1000ms)
    newLoopInterval = Math.max(1000, Math.round(loopInterval - colorDifference * 5));
    newPixelsToSample = Math.min(750, Math.round(pixelsToSample + colorDifference / 2));
  } else if (colorDifference > 220 && colorDifference < 320) {
    // If the difference is significant, reduce the loop interval (minimum 500ms)
    newLoopInterval = 500;
    newPixelsToSample = Math.min(750, Math.round(pixelsToSample + colorDifference));
  } else if (colorDifference > 320) {
    // If the difference is significant, reduce the loop interval (minimum 1000ms)
    newLoopInterval = 500;
    newPixelsToSample = 1000;
  } else if (colorDifference < 20) {
    // If the difference is small, increase the loop interval (maximum 5000ms)
    newLoopInterval = Math.min(2500, loopInterval + 500);
    newPixelsToSample = Math.max(200, Math.round(pixelsToSample - colorDifference));
  }

  return { newLoopInterval, newPixelsToSample };
}

function calculateAverage(pastColors) {
  if (pastColors.length === 0) {
    return 0; // Return 0 if the array is empty to avoid division by zero
  }

  const sum = pastColors.reduce((total, currentValue) => total + currentValue, 0);
  const average = sum / pastColors.length;

  return average;
}

function checkForVideoElement(maxAttempts, interval, callback) {
  let attempts = 0;

  const checkInterval = setInterval(function () {
    video = document.getElementsByTagName('video')[0];

    if (video) {
      clearInterval(checkInterval);
      invertVideoBackground(video, loopInterval, pixelsToSample);
      callback(video);
    } else {
      attempts++;
      if (attempts >= maxAttempts) {
        clearInterval(checkInterval);
        console.log('Video element not found.');
        callback(null);
      }
    }
  }, interval);
}

// Message listener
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
});

//start the process by checking for the video element
checkForVideoElement(20, 2000, function (video) {
  if (video) {
    console.log('start the process by checking for the video element');
    startInversionLoop(video);
  }
});

// Additional function to zoom the video
function zoomVideo(zoomPercentage) {
  video = document.getElementsByTagName('video')[0];
  video.style.transform = `scale(${zoomPercentage / 100})`;
}
