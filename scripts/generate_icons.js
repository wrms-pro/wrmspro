const sharp = require('sharp');
const path = require('path');
const fs = require('fs');

async function generateIcons() {
  const inputPath = path.join(__dirname, '../public/wrms_app_logo.png');
  const iconsDir = path.join(__dirname, '../public/icons');
  
  try {
    if (!fs.existsSync(iconsDir)) {
      fs.mkdirSync(iconsDir, { recursive: true });
    }

    console.log('Generating icons from:', inputPath);
    
    // Generate 192x192
    await sharp(inputPath)
      .resize(192, 192, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .toFile(path.join(iconsDir, 'icon-192.png'));
    console.log('Generated icon-192.png');
      
    // Generate 512x512
    await sharp(inputPath)
      .resize(512, 512, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .toFile(path.join(iconsDir, 'icon-512.png'));
    console.log('Generated icon-512.png');
      
    // Generate Apple Touch Icon (180x180, usually white/black background is better for iOS, but let's try transparent/contain)
    await sharp(inputPath)
      .resize(180, 180, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 1 } }) // Apple touch icon typically prefers solid background
      .toFile(path.join(iconsDir, 'apple-touch-icon.png'));
    console.log('Generated apple-touch-icon.png');
    
    console.log('Done!');
  } catch (error) {
    console.error('Error generating icons:', error);
  }
}

generateIcons();
