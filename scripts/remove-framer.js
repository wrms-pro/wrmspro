const fs = require('fs');

['src/app/(public)/page.tsx', 'src/app/(public)/pricing/page.tsx', 'src/app/(public)/contact/page.tsx'].forEach(file => {
  if (fs.existsSync(file)) {
    let content = fs.readFileSync(file, 'utf8');
    content = content.replace(/import \{ motion \} from 'framer-motion'/g, '');
    content = content.replace(/<motion\.div/g, '<div');
    content = content.replace(/<\/motion\.div>/g, '</div>');
    content = content.replace(/<motion\.h1/g, '<h1');
    content = content.replace(/<\/motion\.h1>/g, '</h1>');
    content = content.replace(/<motion\.p/g, '<p');
    content = content.replace(/<\/motion\.p>/g, '</p>');
    
    // Replace variants with CSS animations
    content = content.replace(/variants=\{[a-zA-Z]+\}/g, 'className="animate-in fade-in slide-in-from-bottom-4 duration-700"');
    
    // Remove all Framer motion specific props
    content = content.replace(/initial=\"[^\"]*\"/g, '');
    content = content.replace(/animate=\"[^\"]*\"/g, '');
    content = content.replace(/initial=\{\{[^\}]*\}\}/g, '');
    content = content.replace(/animate=\{\{[^\}]*\}\}/g, '');
    content = content.replace(/transition=\{\{[^\}]*\}\}/g, '');
    content = content.replace(/whileInView=\{\{[^\}]*\}\}/g, '');
    content = content.replace(/viewport=\{\{[^\}]*\}\}/g, '');
    
    // Fix the background blur animation
    content = content.replace(/className=\"absolute top-1\/4 left-1\/4 h-\[500px\] w-\[500px\] rounded-full bg-primary\/20 blur-\[120px\] mix-blend-screen\"/g, 'className=\"absolute top-1/4 left-1/4 h-[500px] w-[500px] rounded-full bg-primary/20 blur-[120px] mix-blend-screen animate-pulse\"');
    content = content.replace(/className=\"absolute bottom-1\/4 right-1\/4 h-\[600px\] w-\[600px\] rounded-full bg-chart-2\/20 blur-\[120px\] mix-blend-screen\"/g, 'className=\"absolute bottom-1/4 right-1/4 h-[600px] w-[600px] rounded-full bg-chart-2/20 blur-[120px] mix-blend-screen animate-pulse\"');

    fs.writeFileSync(file, content);
    console.log('Removed framer-motion from', file);
  }
});
