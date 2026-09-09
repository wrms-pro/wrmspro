const sharp = require('sharp');
const path = require('path');
const fs = require('fs');

async function generateFavicon() {
  const inputPath = path.join(__dirname, '../public/wrms_app_logo.png');
  const appDir = path.join(__dirname, '../src/app');
  
  try {
    console.log('Generating favicon from:', inputPath);
    
    // Generate a 32x32 icon.png for Next.js app router
    await sharp(inputPath)
      .resize(32, 32, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .toFile(path.join(appDir, 'icon.png'));
    console.log('Generated src/app/icon.png');
    
    // Remove the old favicon.ico
    const oldFaviconPath = path.join(appDir, 'favicon.ico');
    if (fs.existsSync(oldFaviconPath)) {
      fs.unlinkSync(oldFaviconPath);
      console.log('Removed old src/app/favicon.ico');
    }
    
    // Also remove from public if it exists there
    const publicFaviconPath = path.join(__dirname, '../public/favicon.ico');
    if (fs.existsSync(publicFaviconPath)) {
      fs.unlinkSync(publicFaviconPath);
      console.log('Removed old public/favicon.ico');
    }

    console.log('Done!');
  } catch (error) {
    console.error('Error generating favicon:', error);
  }
}

generateFavicon();
