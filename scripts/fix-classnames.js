const fs = require('fs');

['src/app/(public)/page.tsx', 'src/app/(public)/pricing/page.tsx', 'src/app/(public)/contact/page.tsx'].forEach(file => {
  if (fs.existsSync(file)) {
    let content = fs.readFileSync(file, 'utf8');
    
    // Sometimes it's className="foo" className="bar"
    let before;
    do {
      before = content;
      content = content.replace(/className=\"([^\"]+)\"\s+className=\"([^\"]+)\"/g, 'className="$1 $2"');
    } while (before !== content);
    
    fs.writeFileSync(file, content);
    console.log('Fixed classNames in', file);
  }
});
