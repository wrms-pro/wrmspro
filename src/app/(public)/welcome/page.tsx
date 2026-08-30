'use client'

import { motion } from 'framer-motion'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { AuthLogo } from '@/components/auth-logo'
import { ArrowRight, CheckCircle, Zap, Shield, BarChart3, Settings } from 'lucide-react'

export default function LandingPage() {
  const fadeIn = {
    hidden: { opacity: 0, y: 20 },
    visible: { opacity: 1, y: 0 }
  }

  const stagger = {
    visible: { transition: { staggerChildren: 0.1 } }
  }

  return (
    <div className="min-h-screen bg-background selection:bg-primary/30">
      {/* Navigation */}
      <nav className="fixed top-0 z-50 w-full glass-panel border-b border-border/40">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <AuthLogo alt="WRMS Pro" />
          </div>
          <div className="flex items-center gap-4">
            <Link href="/auth/sign-in" className="text-sm font-medium hover:text-primary transition-colors">
              Sign In
            </Link>
            <Button asChild className="rounded-full">
              <Link href="/auth/sign-up">
                Get Started <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="relative overflow-hidden pt-32 pb-20 lg:pt-48 lg:pb-32">
        {/* Background Gradients */}
        <div className="absolute inset-0 z-0">
          <div className="absolute -top-40 -right-40 h-[500px] w-[500px] rounded-full bg-primary/20 blur-[100px] mix-blend-screen" />
          <div className="absolute -bottom-40 -left-40 h-[500px] w-[500px] rounded-full bg-chart-3/20 blur-[100px] mix-blend-screen" />
        </div>

        <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <motion.div 
            initial="hidden"
            animate="visible"
            variants={stagger}
            className="text-center"
          >
            <motion.div variants={fadeIn} className="mb-6 inline-flex items-center rounded-full border border-primary/30 bg-primary/10 px-4 py-1.5 text-sm font-medium text-primary">
              <span className="flex h-2 w-2 rounded-full bg-primary mr-2 animate-pulse"></span>
              WRMS Pro 2.0 is now live
            </motion.div>
            <motion.h1 variants={fadeIn} className="mx-auto max-w-4xl text-5xl font-extrabold tracking-tight sm:text-7xl lg:text-8xl">
              Manage your workshop <br className="hidden sm:block" />
              <span className="gradient-text">like a pro.</span>
            </motion.h1>
            <motion.p variants={fadeIn} className="mx-auto mt-6 max-w-2xl text-lg text-muted-foreground sm:text-xl">
              The ultimate self-hosted workshop management platform. Handle work orders, invoicing, customers, and inventory seamlessly in one beautiful interface.
            </motion.p>
            <motion.div variants={fadeIn} className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-4">
              <Button asChild size="lg" className="rounded-full h-14 px-8 text-base">
                <Link href="/auth/sign-up">
                  Start Your Free Trial
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="rounded-full h-14 px-8 text-base glass hover:bg-white/5">
                <Link href="/auth/sign-in?demo=1">
                  View Interactive Demo
                </Link>
              </Button>
            </motion.div>
          </motion.div>
        </div>
      </section>

      {/* Features Section */}
      <section className="relative z-10 py-20 bg-muted/30 border-t border-border/50">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-16 text-center">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Everything you need to run your shop</h2>
            <p className="mt-4 text-muted-foreground">Built for modern automotive service businesses.</p>
          </div>

          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { icon: <Zap className="h-6 w-6 text-primary" />, title: "Lightning Fast Orders", desc: "Create and manage work orders in seconds with our optimized interface." },
              { icon: <Shield className="h-6 w-6 text-primary" />, title: "Secure & Self-Hosted", desc: "You own your data. Deploy WRMS Pro on your own infrastructure." },
              { icon: <BarChart3 className="h-6 w-6 text-primary" />, title: "Advanced Analytics", desc: "Track revenue, mechanic efficiency, and inventory turnover." },
              { icon: <Settings className="h-6 w-6 text-primary" />, title: "Custom Workflows", desc: "Tailor the platform to match how your specific workshop operates." },
              { icon: <CheckCircle className="h-6 w-6 text-primary" />, title: "Inventory Control", desc: "Never run out of parts with predictive inventory management." },
              { icon: <ArrowRight className="h-6 w-6 text-primary" />, title: "Customer Portal", desc: "Let customers view their service history and pay invoices online." },
            ].map((feature, i) => (
              <motion.div 
                key={i}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.1 }}
                className="glass p-8 rounded-2xl hover:-translate-y-1 transition-transform duration-300"
              >
                <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-xl bg-primary/10">
                  {feature.icon}
                </div>
                <h3 className="mb-2 text-xl font-semibold">{feature.title}</h3>
                <p className="text-muted-foreground">{feature.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>
      
      {/* Footer */}
      <footer className="border-t border-border/40 py-12">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row justify-between items-center">
          <div className="flex items-center gap-2 mb-4 md:mb-0">
            <AuthLogo alt="WRMS Pro" />
            <span className="text-sm text-muted-foreground">© 2026 WRMS Pro. All rights reserved.</span>
          </div>
          <div className="flex gap-6 text-sm text-muted-foreground">
            <Link href="/terms" className="hover:text-foreground transition-colors">Terms</Link>
            <Link href="/privacy" className="hover:text-foreground transition-colors">Privacy</Link>
            <Link href="/contact" className="hover:text-foreground transition-colors">Contact</Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
