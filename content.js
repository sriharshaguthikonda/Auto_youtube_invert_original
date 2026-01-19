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
let bufferDuration = 3000; // 3 seconds buffer
let frameRate = 30; // Assumed frame rate
let bufferFrameCount = (bufferDuration / 1000) * frameRate;
let animationFrameId = null;
let lastProcessedTime = 0;

// Buffer-based preprocessing variables
let videoBuffer = [];
let maxVideoBufferSize = 90; // 3 seconds at 30fps
let bufferWriteIndex = 0;
let bufferReadIndex = 0;
let isBuffering = false;

// GPU acceleration variables
let gpuCanvas = null;
let gpuContext = null;
let gpuProgram = null;
let gpuTexture = null;
let gpuFrameBuffer = null;
let gpuSupported = false;

// Performance monitoring variables
let performanceStats = {
  framesProcessed: 0,
  bufferHits: 0,
  bufferMisses: 0,
  averageProcessingTime: 0,
  lastFrameTime: 0,
  preprocessingActive: false,
  bufferStats: {
    framesBuffered: 0,
    bufferUtilization: 0,
    droppedFrames: 0
  },
  gpuStats: {
    gpuEnabled: false,
    gpuProcessingTime: 0,
    gpuFrameCount: 0
  }
};


function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function initializeGPU() {
  try {
    // Create GPU canvas
    gpuCanvas = document.createElement('canvas');
    gpuCanvas.width = 320; // Smaller size for GPU processing
    gpuCanvas.height = 240;
    
    // Try to get WebGL context
    gpuContext = gpuCanvas.getContext('webgl') || gpuCanvas.getContext('experimental-webgl');
    
    if (!gpuContext) {
      console.log('WebGL not supported, falling back to CPU');
      return false;
    }
    
    // Vertex shader (simple pass-through)
    const vertexShaderSource = `
      attribute vec2 a_position;
      attribute vec2 a_texCoord;
      varying vec2 v_texCoord;
      void main() {
        gl_Position = vec4(a_position, 0.0, 1.0);
        v_texCoord = a_texCoord;
      }
    `;
    
    // Fragment shader for brightness calculation
    const fragmentShaderSource = `
      precision mediump float;
      varying vec2 v_texCoord;
      uniform sampler2D u_image;
      uniform vec2 u_resolution;
      uniform float u_sampleCount;
      
      void main() {
        float totalBrightness = 0.0;
        float sampleStep = 1.0 / u_sampleCount;
        
        // Sample pixels in a grid pattern without loop index comparisons
        float samples = u_sampleCount * u_sampleCount;
        for(float i = 0.0; i < u_sampleCount; i++) {
          for(float j = 0.0; j < u_sampleCount; j++) {
            vec2 coord = vec2(i / u_sampleCount, j / u_sampleCount);
            vec4 color = texture2D(u_image, coord);
            float brightness = dot(color.rgb, vec3(0.299, 0.587, 0.114));
            totalBrightness += brightness;
          }
        }
        
        float avgBrightness = totalBrightness / samples;
        gl_FragColor = vec4(avgBrightness, avgBrightness, avgBrightness, 1.0);
      }
    `;
    
    // Create and compile shaders
    const vertexShader = createShader(gpuContext, gpuContext.VERTEX_SHADER, vertexShaderSource);
    const fragmentShader = createShader(gpuContext, gpuContext.FRAGMENT_SHADER, fragmentShaderSource);
    
    if (!vertexShader || !fragmentShader) {
      console.log('Shader compilation failed, falling back to CPU');
      return false;
    }
    
    // Create program
    gpuProgram = gpuContext.createProgram();
    gpuContext.attachShader(gpuProgram, vertexShader);
    gpuContext.attachShader(gpuProgram, fragmentShader);
    gpuContext.linkProgram(gpuProgram);
    
    if (!gpuContext.getProgramParameter(gpuProgram, gpuContext.LINK_STATUS)) {
      console.log('Program linking failed, falling back to CPU');
      return false;
    }
    
    // Set up geometry (full-screen quad)
    const positions = new Float32Array([
      -1, -1,  1, -1,  -1, 1,
      -1, 1,   1, -1,   1, 1
    ]);
    
    const texCoords = new Float32Array([
      0, 1,  1, 1,  0, 0,
      0, 0,  1, 1,  1, 0
    ]);
    
    // Create buffers
    const positionBuffer = gpuContext.createBuffer();
    gpuContext.bindBuffer(gpuContext.ARRAY_BUFFER, positionBuffer);
    gpuContext.bufferData(gpuContext.ARRAY_BUFFER, positions, gpuContext.STATIC_DRAW);
    
    const texCoordBuffer = gpuContext.createBuffer();
    gpuContext.bindBuffer(gpuContext.ARRAY_BUFFER, texCoordBuffer);
    gpuContext.bufferData(gpuContext.ARRAY_BUFFER, texCoords, gpuContext.STATIC_DRAW);
    
    // Create texture
    gpuTexture = gpuContext.createTexture();
    gpuContext.bindTexture(gpuContext.TEXTURE_2D, gpuTexture);
    gpuContext.texParameteri(gpuContext.TEXTURE_2D, gpuContext.TEXTURE_WRAP_S, gpuContext.CLAMP_TO_EDGE);
    gpuContext.texParameteri(gpuContext.TEXTURE_2D, gpuContext.TEXTURE_WRAP_T, gpuContext.CLAMP_TO_EDGE);
    gpuContext.texParameteri(gpuContext.TEXTURE_2D, gpuContext.TEXTURE_MIN_FILTER, gpuContext.LINEAR);
    gpuContext.texParameteri(gpuContext.TEXTURE_2D, gpuContext.TEXTURE_MAG_FILTER, gpuContext.LINEAR);
    
    // Create framebuffer for reading back
    gpuFrameBuffer = gpuContext.createFramebuffer();
    
    gpuSupported = true;
    performanceStats.gpuStats.gpuEnabled = true;
    console.log('GPU acceleration initialized successfully');
    return true;
    
  } catch (error) {
    console.log('GPU initialization failed:', error);
    return false;
  }
}

function createShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.error('Shader compilation error:', gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  
  return shader;
}

function initializePreprocessing() {
  if (!video) return;
  
  // Create preprocessing canvas with willReadFrequently optimization
  preprocessingCanvas = document.createElement('canvas');
  preprocessingCanvas.width = video.videoWidth;
  preprocessingCanvas.height = video.videoHeight;
  preprocessingCtx = preprocessingCanvas.getContext('2d', { willReadFrequently: true });
  
  // Initialize video buffer - NO SEEKING, just capture natural playback
  videoBuffer = new Array(maxVideoBufferSize).fill(null);
  bufferWriteIndex = 0;
  bufferReadIndex = 0;
  isBuffering = true;
  
  // Initialize GPU acceleration
  initializeGPU();
  
  console.log('Buffer-based preprocessing system initialized with GPU acceleration');
}

function captureCurrentFrame() {
  if (!video || !preprocessingCanvas || video.paused || video.ended) return null;
  
  try {
    const currentTime = video.currentTime;
    let brightness;
    
    // Try GPU acceleration first
    const gpuBrightness = calculateBrightnessGPU(video);
    if (gpuBrightness !== null) {
      brightness = gpuBrightness;
    } else {
      // Fall back to CPU processing
      preprocessingCtx.drawImage(video, 0, 0, preprocessingCanvas.width, preprocessingCanvas.height);
      const imageData = preprocessingCtx.getImageData(0, 0, preprocessingCanvas.width, preprocessingCanvas.height);
      brightness = calculateFrameBrightness(imageData);
    }
    
    return {
      timestamp: currentTime,
      brightness: brightness,
      shouldInvert: brightness > thresholdBrightness,
      processedAt: Date.now(),
      processedWithGPU: gpuBrightness !== null
    };
  } catch (error) {
    console.error('Error capturing frame:', error);
    return null;
  }
}

function bufferFrames() {
  if (!isBuffering) return;
  
  const frameData = captureCurrentFrame();
  if (frameData) {
    // Add to circular buffer
    videoBuffer[bufferWriteIndex] = frameData;
    bufferWriteIndex = (bufferWriteIndex + 1) % maxVideoBufferSize;
    
    performanceStats.bufferStats.framesBuffered++;
    performanceStats.bufferStats.bufferUtilization = 
      videoBuffer.filter(f => f !== null).length / maxVideoBufferSize;
    
    // Remove old frames to maintain buffer size
    if (videoBuffer[bufferReadIndex] && 
        (Date.now() - videoBuffer[bufferReadIndex].processedAt) > bufferDuration) {
      videoBuffer[bufferReadIndex] = null;
      bufferReadIndex = (bufferReadIndex + 1) % maxVideoBufferSize;
      performanceStats.bufferStats.droppedFrames++;
    }
  }
}

function findPreprocessedFrame(targetTime) {
  // Find the closest preprocessed frame to target time
  let closestFrame = null;
  let closestTimeDiff = Infinity;
  
  for (let i = 0; i < videoBuffer.length; i++) {
    const frame = videoBuffer[i];
    if (frame && frame !== null) {
      const timeDiff = Math.abs(frame.timestamp - targetTime);
      if (timeDiff < closestTimeDiff) {
        closestTimeDiff = timeDiff;
        closestFrame = frame;
      }
    }
  }
  
  // Return frame if it's close enough (within 100ms)
  if (closestFrame && closestTimeDiff < 0.1) {
    return closestFrame;
  }
  return null;
}

function applyInversionFromBuffer() {
  if (!video) return;
  
  const currentTime = video.currentTime;
  const preprocessedFrame = findPreprocessedFrame(currentTime);
  
  if (preprocessedFrame) {
    // Use preprocessed data for instant inversion
    video.style.filter = `invert(${preprocessedFrame.shouldInvert ? '100%' : '0%'})`;
    performanceStats.bufferHits++;
    performanceStats.lastFrameTime = currentTime;
  } else {
    performanceStats.bufferMisses++;
  }
}

function startBufferingSystem() {
  if (preprocessingInterval) {
    clearInterval(preprocessingInterval);
  }
  
  // Buffer frames at 30fps without seeking
  preprocessingInterval = setInterval(() => {
    bufferFrames();
  }, 1000 / 30); // 30fps
  
  console.log('Buffer-based preprocessing started');
}

// Remove all the old seeking-based functions
async function preprocessFrames() {
  // This function is now handled by bufferFrames()
  return;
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

function calculateBrightnessGPU(videoElement) {
  if (!gpuSupported || !gpuContext || !gpuProgram) {
    return null; // Fall back to CPU
  }
  
  try {
    const startTime = performance.now();
    
    // Use GPU canvas for processing
    const gpuCtx = gpuCanvas.getContext('2d');
    gpuCtx.drawImage(videoElement, 0, 0, gpuCanvas.width, gpuCanvas.height);
    
    // Set up WebGL rendering
    gpuContext.useProgram(gpuProgram);
    
    // Bind texture with video frame
    gpuContext.bindTexture(gpuContext.TEXTURE_2D, gpuTexture);
    gpuContext.texImage2D(gpuContext.TEXTURE_2D, 0, gpuContext.RGBA, gpuContext.RGBA, gpuContext.UNSIGNED_BYTE, gpuCanvas);
    
    // Set uniforms
    const resolutionLocation = gpuContext.getUniformLocation(gpuProgram, 'u_resolution');
    const sampleCountLocation = gpuContext.getUniformLocation(gpuProgram, 'u_sampleCount');
    gpuContext.uniform2f(resolutionLocation, gpuCanvas.width, gpuCanvas.height);
    gpuContext.uniform1f(sampleCountLocation, Math.sqrt(pixelsToSample)); // Grid sampling
    
    // Set up attributes
    const positionLocation = gpuContext.getAttribLocation(gpuProgram, 'a_position');
    const texCoordLocation = gpuContext.getAttribLocation(gpuProgram, 'a_texCoord');
    
    gpuContext.bindBuffer(gpuContext.ARRAY_BUFFER, gpuContext.createBuffer());
    gpuContext.bufferData(gpuContext.ARRAY_BUFFER, new Float32Array([
      -1, -1,  1, -1,  -1, 1,
      -1, 1,   1, -1,   1, 1
    ]), gpuContext.STATIC_DRAW);
    gpuContext.enableVertexAttribArray(positionLocation);
    gpuContext.vertexAttribPointer(positionLocation, 2, gpuContext.FLOAT, false, 0, 0);
    
    gpuContext.bindBuffer(gpuContext.ARRAY_BUFFER, gpuContext.createBuffer());
    gpuContext.bufferData(gpuContext.ARRAY_BUFFER, new Float32Array([
      0, 1,  1, 1,  0, 0,
      0, 0,  1, 1,  1, 0
    ]), gpuContext.STATIC_DRAW);
    gpuContext.enableVertexAttribArray(texCoordLocation);
    gpuContext.vertexAttribPointer(texCoordLocation, 2, gpuContext.FLOAT, false, 0, 0);
    
    // Render to framebuffer
    gpuContext.bindFramebuffer(gpuContext.FRAMEBUFFER, gpuFrameBuffer);
    gpuContext.framebufferTexture2D(gpuContext.FRAMEBUFFER, gpuContext.COLOR_ATTACHMENT0, gpuContext.TEXTURE_2D, gpuTexture, 0);
    
    gpuContext.viewport(0, 0, 1, 1); // Small viewport for performance
    gpuContext.clear(gpuContext.COLOR_BUFFER_BIT);
    gpuContext.drawArrays(gpuContext.TRIANGLES, 0, 6);
    
    // Read back the result (single pixel with average brightness)
    const pixels = new Uint8Array(4);
    gpuContext.readPixels(0, 0, 1, 1, gpuContext.RGBA, gpuContext.UNSIGNED_BYTE, pixels);
    
    const brightness = Math.round(pixels[0] * 3); // Convert back to RGB scale
    
    // Update GPU stats
    const processingTime = performance.now() - startTime;
    performanceStats.gpuStats.gpuProcessingTime = 
      (performanceStats.gpuStats.gpuProcessingTime + processingTime) / 2;
    performanceStats.gpuStats.gpuFrameCount++;
    
    return brightness;
    
  } catch (error) {
    console.error('GPU processing error:', error);
    return null; // Fall back to CPU
  }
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
    invertVideoBackground();
    await sleep(loopInterval);
  }
}

// Start the working system - use the simple approach that works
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
    // Try to use buffered preprocessing first
    if (videoBuffer.length > 0 && videoBuffer.some(f => f !== null)) {
      applyInversionFromBuffer();
    } else {
      // Initialize buffer system if not done
      if (!preprocessingCanvas) {
        initializePreprocessing();
        startBufferingSystem();
      }
      
      // Fallback to real-time processing while buffer builds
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

function startAdaptivePreprocessing() {
  if (preprocessingInterval) {
    clearInterval(preprocessingInterval);
  }
  
  // Run adaptive preprocessing every 3 seconds
  preprocessingInterval = setInterval(async () => {
    await preprocessFrames();
  }, 3000);
  
  console.log('Adaptive preprocessing system started');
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
