# YouTube Auto Inverter

A Chrome extension that automatically inverts YouTube video colors when the background is too bright, reducing eye strain during nighttime viewing.

## Features

- **Automatic Color Inversion**: Intelligently detects bright video backgrounds and inverts colors for better visibility
- **Smart Detection**: Samples video frames to determine optimal inversion settings
- **Performance Optimized**: Uses efficient algorithms to minimize impact on system resources
- **Lightweight**: No external dependencies, runs entirely in the browser
- **Privacy Focused**: Processes all video data locally - no video data is sent to any servers

## How It Works

The extension analyzes the brightness of YouTube videos in real-time. When it detects that a video has a bright background that might cause eye strain, it automatically inverts the colors. The detection is smart enough to:

- Sample random pixels from the video frames
- Calculate average brightness
- Apply inversion only when necessary
- Adjust sensitivity based on content changes

## Installation

1. Clone or download this repository
2. Open Chrome and navigate to `chrome://extensions/`
3. Enable "Developer mode" in the top-right corner
4. Click "Load unpacked" and select the extension directory

## Usage

1. The extension works automatically on YouTube and embedded YouTube videos
2. No configuration needed - it starts working as soon as you load a video
3. The extension will automatically detect and adjust to different video qualities and aspect ratios

## Technical Details

- Built with vanilla JavaScript
- Uses HTML5 Canvas for video frame analysis
- Implements adaptive sampling to maintain performance
- Lightweight and efficient implementation

## Contributing

Contributions are welcome! Feel free to submit issues or pull requests.

## License

This project is open source and available under the [MIT License](LICENSE).
