const sharp = require('sharp');
const path = require('path');
const fs = require('fs');

async function processLogo() {
  const publicDir = path.join(__dirname, '../public');
  const sourceLogo = path.join(publicDir, 'wrms_pro_logo.png');
  const appLogo = path.join(publicDir, 'wrms_app_logo.png');
  
  // Backup original
  if (!fs.existsSync(sourceLogo + '.bak')) {
    fs.copyFileSync(sourceLogo, sourceLogo + '.bak');
  }

  try {
    console.log('Trimming transparent space from:', sourceLogo);
    
    // Read the original image, trim it (removes transparent pixels from edges)
    // We will save it to a temporary buffer first
    const trimmedBuffer = await sharp(sourceLogo + '.bak')
      .trim() 
      .toBuffer();
      
    // Write the trimmed version over both logo files to ensure they are identical and trimmed
    fs.writeFileSync(sourceLogo, trimmedBuffer);
    fs.writeFileSync(appLogo, trimmedBuffer);
    console.log('Trimmed logo saved to wrms_pro_logo.png and wrms_app_logo.png');

    // Run the existing generator scripts
    require('./generate_icons');
    require('./generate_favicon');
    
  } catch (error) {
    console.error('Error processing logo:', error);
  }
}

processLogo();
