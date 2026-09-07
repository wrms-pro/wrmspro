"use client"


import Link from 'next/link'
import Image from 'next/image'
import { Button } from '@/components/ui/button'
import { AuthLogo } from '@/components/auth-logo'
import {
  ArrowRight, Shield, BarChart3,
  Settings, Wrench, FileText, Users, Package,
  CalendarDays, Smartphone, ChevronRight, Star, Car
} from 'lucide-react'

const fadeIn = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: "easeOut" } }
}

const staggerContainer = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.1
    }
  }
}

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-background selection:bg-primary/30 text-foreground overflow-hidden">
      {/* Navigation */}
      <nav className="fixed top-0 z-50 w-full glass-panel border-b border-border/40 transition-all">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <AuthLogo alt="WRMS Pro" />
          </div>
          <div className="hidden md:flex items-center gap-8 text-sm font-medium text-muted-foreground">
            <Link href="#features" className="hover:text-foreground transition-colors">Features</Link>
            <Link href="#workflow" className="hover:text-foreground transition-colors">Workflow</Link>
            <Link href="#testimonials" className="hover:text-foreground transition-colors">Testimonials</Link>
          </div>
          <div className="flex items-center gap-4">
            <Link href="/auth/sign-in" className="text-sm font-medium hover:text-primary transition-colors">
              Sign In
            </Link>
            <Button asChild className="rounded-full shadow-lg shadow-primary/20 hover:shadow-primary/30 transition-all">
              <Link href="/auth/sign-up">
                Get Started <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="relative pt-32 pb-20 lg:pt-48 lg:pb-32 overflow-hidden">
        {/* Dynamic Background */}
        <div className="absolute inset-0 z-0 flex items-center justify-center overflow-hidden pointer-events-none">
          <div 
            
            
            className="absolute top-1/4 left-1/4 h-[500px] w-[500px] rounded-full bg-primary/20 blur-[120px] mix-blend-screen animate-pulse" 
          />
          <div 
            
            
            className="absolute bottom-1/4 right-1/4 h-[600px] w-[600px] rounded-full bg-chart-2/20 blur-[120px] mix-blend-screen animate-pulse" 
          />
        </div>

        <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div 
            
            
            className="animate-in fade-in slide-in-from-bottom-4 duration-700 text-center max-w-4xl mx-auto"
          >
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-700 mb-8 flex justify-center">
              <div className="inline-flex items-center rounded-full border border-primary/30 bg-primary/10 px-4 py-1.5 text-sm font-medium text-primary backdrop-blur-sm shadow-sm shadow-primary/20">
                <span className="flex h-2 w-2 rounded-full bg-primary mr-2 animate-pulse"></span>
                WRMS Pro 2.0 is now live — Discover the new era of workshops
              </div>
            </div>
            
            <h1 className="animate-in fade-in slide-in-from-bottom-4 duration-700 text-5xl font-extrabold tracking-tight sm:text-7xl lg:text-8xl mb-6">
              Run your workshop <br className="hidden sm:block" />
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary to-chart-4">with precision.</span>
            </h1>
            
            <p className="animate-in fade-in slide-in-from-bottom-4 duration-700 mx-auto max-w-2xl text-lg text-muted-foreground sm:text-xl mb-10 leading-relaxed">
              The ultimate self-hosted workshop management platform. Handle work orders, invoicing, customers, and inventory seamlessly in one beautifully engineered interface.
            </p>
            
            <div className="animate-in fade-in slide-in-from-bottom-4 duration-700 flex flex-col sm:flex-row items-center justify-center gap-4">
              <Button asChild size="lg" className="rounded-full h-14 px-8 text-base shadow-xl shadow-primary/25 hover:scale-105 transition-transform duration-300">
                <Link href="/auth/sign-up">
                  Start Your Free Trial
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="rounded-full h-14 px-8 text-base glass hover:bg-white/5 hover:scale-105 transition-transform duration-300 border-border/50">
                <Link href="/auth/sign-in?demo=1">
                  View Interactive Demo <ChevronRight className="ml-2 h-4 w-4" />
                </Link>
              </Button>
            </div>

            <div className="animate-in fade-in slide-in-from-bottom-4 duration-700 mt-20 pt-10 border-t border-border/50 flex flex-col items-center">
              <p className="text-sm font-medium text-muted-foreground mb-6 uppercase tracking-wider">Trusted by top automotive service centers</p>
              <div className="flex flex-wrap justify-center gap-10 opacity-60 grayscale hover:grayscale-0 transition-all duration-500">
                <div className="flex items-center gap-2 font-bold text-xl hover:text-primary transition-colors"><Settings className="size-6" /> AutoTech</div>
                <div className="flex items-center gap-2 font-bold text-xl hover:text-chart-2 transition-colors"><Wrench className="size-6" /> ProMechanics</div>
                <div className="flex items-center gap-2 font-bold text-xl hover:text-chart-3 transition-colors"><Car className="size-6" /> EliteGarage</div>
                <div className="flex items-center gap-2 font-bold text-xl hover:text-chart-4 transition-colors"><Shield className="size-6" /> SecureMotors</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Bento Grid Features Section */}
      <section id="features" className="relative z-10 py-24 bg-muted/20 border-y border-border/50">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-16 text-center max-w-3xl mx-auto">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl mb-4">Everything you need, in one place</h2>
            <p className="text-lg text-muted-foreground">Built for modern automotive service businesses. Streamline every aspect of your operations with our comprehensive suite of tools.</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div 
              
              
              
              className="md:col-span-2 glass p-10 rounded-3xl relative overflow-hidden group hover:border-primary/50 transition-colors shadow-lg shadow-background/5"
            >
              <div className="absolute -top-10 -right-10 p-8 opacity-5 group-hover:opacity-20 transition-all duration-500 group-hover:scale-110">
                <FileText className="w-64 h-64 text-primary" />
              </div>
              <div className="relative z-10">
                <div className="mb-6 inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary shadow-inner">
                  <Wrench className="h-8 w-8" />
                </div>
                <h3 className="mb-3 text-3xl font-bold">Lightning Fast Work Orders</h3>
                <p className="text-muted-foreground max-w-md text-lg leading-relaxed">Create, assign, and manage work orders in seconds. Track progress, add parts, and log labor time seamlessly with our optimized interface.</p>
              </div>
            </div>

            <div 
              
              
              
              
              className="glass p-10 rounded-3xl hover:border-chart-2/50 transition-colors shadow-lg shadow-background/5 group"
            >
              <div className="mb-6 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-chart-2/10 text-chart-2 shadow-inner group-hover:scale-110 transition-transform">
                <Package className="h-7 w-7" />
              </div>
              <h3 className="mb-3 text-2xl font-bold">Inventory Control</h3>
              <p className="text-muted-foreground leading-relaxed">Never run out of parts. Predictive management, low stock alerts, and instant part lookups.</p>
            </div>

            <div 
              
              
              
              
              className="glass p-10 rounded-3xl hover:border-chart-3/50 transition-colors shadow-lg shadow-background/5 group"
            >
              <div className="mb-6 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-chart-3/10 text-chart-3 shadow-inner group-hover:scale-110 transition-transform">
                <Users className="h-7 w-7" />
              </div>
              <h3 className="mb-3 text-2xl font-bold">Customer CRM</h3>
              <p className="text-muted-foreground leading-relaxed">Build lasting relationships. Track service history, manage appointments, and send automated reminders.</p>
            </div>

            <div 
              
              
              
              
              className="md:col-span-2 glass p-10 rounded-3xl relative overflow-hidden group hover:border-chart-4/50 transition-colors shadow-lg shadow-background/5"
            >
              <div className="absolute -bottom-10 -right-10 p-8 opacity-5 group-hover:opacity-20 transition-all duration-500 group-hover:scale-110">
                <BarChart3 className="w-64 h-64 text-chart-4" />
              </div>
              <div className="relative z-10">
                <div className="mb-6 inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-chart-4/10 text-chart-4 shadow-inner">
                  <BarChart3 className="h-8 w-8" />
                </div>
                <h3 className="mb-3 text-3xl font-bold">Advanced Analytics & Reporting</h3>
                <p className="text-muted-foreground max-w-md text-lg leading-relaxed">Make data-driven decisions. Track revenue, mechanic efficiency, inventory turnover, and shop profitability in real-time.</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Highlights Section */}
      <section id="workflow" className="py-24 relative overflow-hidden">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid lg:grid-cols-2 gap-16 items-center">
            <div 
              
              
              
              className="space-y-8"
            >
              <h2 className="text-3xl font-bold tracking-tight sm:text-4xl leading-tight">Designed for speed, built for reliability.</h2>
              <p className="text-lg text-muted-foreground leading-relaxed">Experience a workshop management system that gets out of your way and lets you focus on what matters — fixing vehicles and growing your business.</p>
              
              <div className="space-y-8 mt-8">
                {[
                  { icon: Shield, title: "Self-Hosted & Secure", desc: "You own your data. Deploy WRMS Pro on your own infrastructure with total control." },
                  { icon: Smartphone, title: "Customer Portal", desc: "Let customers view their service history, approve quotes, and pay invoices online." },
                  { icon: CalendarDays, title: "Smart Scheduling", desc: "Optimize your bay utilization with intelligent drag-and-drop scheduling." }
                ].map((item, i) => (
                  <div key={i} className="flex gap-5 group">
                    <div className="flex-shrink-0 mt-1 h-12 w-12 rounded-2xl bg-primary/10 flex items-center justify-center text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                      <item.icon className="h-6 w-6" />
                    </div>
                    <div>
                      <h4 className="text-xl font-semibold mb-2">{item.title}</h4>
                      <p className="text-muted-foreground leading-relaxed">{item.desc}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
            
            <div 
              
              
              
              className="relative lg:ml-10"
            >
              <div className="absolute inset-0 bg-gradient-to-tr from-primary/30 to-chart-4/30 rounded-[3rem] blur-3xl" />
              <div className="relative glass border border-border/50 rounded-3xl p-2 shadow-2xl overflow-hidden">
                <Image 
                  src="/hero-mockup.jpg" 
                  alt="WRMS Pro Dashboard" 
                  width={1920} 
                  height={1080} 
                  className="rounded-2xl object-cover w-full h-auto"
                  priority
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Testimonials Section */}
      <section id="testimonials" className="py-24 relative overflow-hidden bg-muted/10 border-t border-border/50">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-16 text-center max-w-3xl mx-auto">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl mb-4">Loved by workshop owners</h2>
            <p className="text-lg text-muted-foreground">Don't just take our word for it. See what our users have to say.</p>
          </div>
          
          <div className="grid md:grid-cols-3 gap-8">
            {[
              { name: "Alex Mercer", role: "Owner, AutoTech", text: "WRMS Pro completely revolutionized how we handle our daily operations. Work orders are now a breeze and our customers love the portal." },
              { name: "Sarah Jenkins", role: "Manager, ProMechanics", text: "The analytics and reporting tools gave us insights we never knew we needed. We increased our shop's efficiency by 30% in the first month." },
              { name: "Michael Chen", role: "Lead Tech, EliteGarage", text: "Finally, a workshop system that is actually fast and responsive. The interface is clean, modern, and gets out of your way." }
            ].map((testimonial, i) => (
              <div 
                key={i}
                
                
                
                
                className="glass p-8 rounded-3xl flex flex-col justify-between"
              >
                <div>
                  <div className="flex gap-1 mb-4 text-chart-3">
                    {[1,2,3,4,5].map(star => <Star key={star} className="w-5 h-5 fill-current" />)}
                  </div>
                  <p className="text-lg mb-6 leading-relaxed">"{testimonial.text}"</p>
                </div>
                <div>
                  <h4 className="font-bold">{testimonial.name}</h4>
                  <p className="text-sm text-muted-foreground">{testimonial.role}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section className="py-24 relative overflow-hidden bg-background">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <div className="mb-16 text-center">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl mb-4">Frequently asked questions</h2>
            <p className="text-lg text-muted-foreground">Everything you need to know about the platform.</p>
          </div>
          
          <div className="space-y-6">
            {[
              { q: "Is WRMS Pro difficult to set up?", a: "Not at all. Our intuitive onboarding process gets your workshop up and running in minutes. You can import your existing customers and inventory seamlessly." },
              { q: "Can I use it on multiple devices?", a: "Yes. WRMS Pro is a cloud-based platform that works flawlessly on desktops, tablets, and smartphones. Your mechanics can update work orders right from the bay." },
              { q: "Is my shop's data secure?", a: "Security is our top priority. We use enterprise-grade encryption for all your data, and we offer self-hosted options if you want complete control over your infrastructure." },
              { q: "Do you offer support if we get stuck?", a: "Absolutely. Our dedicated support team is available via email and live chat. Professional and Enterprise plans also include priority phone support." }
            ].map((faq, i) => (
              <div 
                key={i}
                
                
                
                
                className="glass p-6 rounded-2xl border-border/40"
              >
                <h4 className="text-lg font-bold mb-2">{faq.q}</h4>
                <p className="text-muted-foreground leading-relaxed">{faq.a}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-24 relative overflow-hidden">
        <div className="absolute inset-0 bg-primary/5" />
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 relative z-10 text-center">
          <div
            
            
            
            className="glass rounded-[3rem] p-12 md:p-24 border-primary/20 shadow-2xl shadow-primary/10 relative overflow-hidden"
          >
            <div className="absolute inset-0 bg-gradient-to-b from-primary/10 to-transparent pointer-events-none" />
            <div className="relative z-10">
              <h2 className="text-4xl md:text-6xl font-extrabold tracking-tight mb-6">Ready to transform your workshop?</h2>
              <p className="text-xl text-muted-foreground mb-10 max-w-2xl mx-auto leading-relaxed">Join the hundreds of modern automotive businesses that rely on WRMS Pro every day.</p>
              <div className="flex flex-col sm:flex-row gap-4 justify-center">
                <Button asChild size="lg" className="rounded-full h-16 px-12 text-lg shadow-xl shadow-primary/25 hover:scale-105 transition-transform duration-300">
                  <Link href="/auth/sign-up">
                    Get Started Now <ArrowRight className="ml-2 h-5 w-5" />
                  </Link>
                </Button>
              </div>
              <p className="mt-8 text-sm text-muted-foreground">No credit card required. 14-day free trial.</p>
            </div>
          </div>
        </div>
      </section>
      
      {/* Footer */}
      <footer className="border-t border-border/40 pt-16 pb-8 bg-background relative z-10">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-8 mb-16">
            <div className="col-span-2 md:col-span-2">
              <AuthLogo alt="WRMS Pro" />
              <p className="mt-6 text-muted-foreground max-w-sm leading-relaxed">
                The ultimate workshop management platform. Built by professionals, for professionals. Secure, fast, and reliable.
              </p>
            </div>
            <div>
              <h4 className="font-bold mb-6 text-foreground text-lg">Product</h4>
              <ul className="space-y-4 text-muted-foreground">
                <li><Link href="#features" className="hover:text-primary transition-colors">Features</Link></li>
                <li><Link href="/pricing" className="hover:text-primary transition-colors">Pricing</Link></li>
                <li><Link href="/changelog" className="hover:text-primary transition-colors">Changelog</Link></li>
              </ul>
            </div>
            <div>
              <h4 className="font-bold mb-6 text-foreground text-lg">Resources</h4>
              <ul className="space-y-4 text-muted-foreground">
                <li><Link href="/docs" className="hover:text-primary transition-colors">Documentation</Link></li>
                <li><Link href="/blog" className="hover:text-primary transition-colors">Blog</Link></li>
                <li><Link href="/support" className="hover:text-primary transition-colors">Help Center</Link></li>
              </ul>
            </div>
            <div>
              <h4 className="font-bold mb-6 text-foreground text-lg">Legal</h4>
              <ul className="space-y-4 text-muted-foreground">
                <li><Link href="/terms" className="hover:text-primary transition-colors">Terms of Service</Link></li>
                <li><Link href="/privacy" className="hover:text-primary transition-colors">Privacy Policy</Link></li>
                <li><Link href="/contact" className="hover:text-primary transition-colors">Contact Us</Link></li>
              </ul>
            </div>
          </div>
          <div className="border-t border-border/40 pt-8 flex flex-col md:flex-row justify-between items-center gap-4">
            <span className="text-sm text-muted-foreground font-medium">© 2026 WRMS Pro. All rights reserved.</span>
            <div className="flex gap-6 text-muted-foreground">
              {/* Social icons placeholders */}
              <Link href="#" className="hover:text-primary transition-colors"><span className="sr-only">Twitter</span>
                <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M8.29 20.251c7.547 0 11.675-6.253 11.675-11.675 0-.178 0-.355-.012-.53A8.348 8.348 0 0022 5.92a8.19 8.19 0 01-2.357.646 4.118 4.118 0 001.804-2.27 8.224 8.224 0 01-2.605.996 4.107 4.107 0 00-6.993 3.743 11.65 11.65 0 01-8.457-4.287 4.106 4.106 0 001.27 5.477A4.072 4.072 0 012.8 9.713v.052a4.105 4.105 0 003.292 4.022 4.095 4.095 0 01-1.853.07 4.108 4.108 0 003.834 2.85A8.233 8.233 0 012 18.407a11.616 11.616 0 006.29 1.84" />
                </svg>
              </Link>
              <Link href="#" className="hover:text-primary transition-colors"><span className="sr-only">GitHub</span>
                <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path fillRule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" clipRule="evenodd" />
                </svg>
              </Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  )
}
