"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useGlassModal } from "@/components/glass-modal";
import { Loader2, ArrowRight, CheckCircle2, Wrench, Sparkles, Building2 } from "lucide-react";
import { createOnboardingOrg } from "../Actions/createOnboardingOrg";

type WizardStep = "welcome" | "workshopName" | "sampleData" | "provisioning";

export function OnboardingWizard({ redirectTo, userName }: { redirectTo?: string, userName: string }) {
  const t = useTranslations("onboarding.form");
  const [step, setStep] = useState<WizardStep>("welcome");
  const [workshopName, setWorkshopName] = useState("");
  const [loadSampleData, setLoadSampleData] = useState<boolean | null>(null);
  const router = useRouter();
  const modal = useGlassModal();

  useEffect(() => {
    // Extract first name and suggest a workshop name
    const firstName = userName ? userName.split(" ")[0] : "My";
    setWorkshopName(`${firstName}'s Workshop`);
  }, [userName]);

  const handleLaunch = async (withSampleData: boolean) => {
    setLoadSampleData(withSampleData);
    setStep("provisioning");

    try {
      const result = await createOnboardingOrg({ workshopName, loadSampleData: withSampleData });
      if (!result.success) {
        modal.open("error", t("setupFailed"), result.error || t("couldNotCreate"));
        setStep("sampleData"); // rollback
      } else {
        router.push(redirectTo || "/");
        router.refresh();
      }
    } catch {
      modal.open("error", t("setupFailed"), t("unexpectedError"));
      setStep("sampleData");
    }
  };

  return (
    <div className="relative z-10 w-full max-w-xl overflow-hidden rounded-3xl bg-background/80 backdrop-blur-xl shadow-2xl border border-white/10 p-8 sm:p-12 transition-all duration-500 ease-in-out">
      
      {/* Step 1: Welcome */}
      {step === "welcome" && (
        <div className="flex flex-col items-center text-center animate-in fade-in slide-in-from-bottom-8 duration-700">
          <div className="mb-6 flex h-20 w-20 items-center justify-center rounded-2xl bg-brand/10 shadow-inner">
            <Sparkles className="h-10 w-10 text-brand" />
          </div>
          <h1 className="text-3xl font-bold tracking-tight mb-3">
            Welcome to WRMS Pro{userName ? `, ${userName.split(' ')[0]}` : ""}!
          </h1>
          <p className="text-muted-foreground text-lg mb-10 max-w-md">
            The all-in-one operating system for modern auto repair shops. Let's get your workspace set up in just two clicks.
          </p>
          <Button size="lg" className="h-14 w-full sm:w-auto px-10 text-lg rounded-full" onClick={() => setStep("workshopName")}>
            Get Started <ArrowRight className="ml-2 h-5 w-5" />
          </Button>
        </div>
      )}

      {/* Step 2: Workshop Name */}
      {step === "workshopName" && (
        <div className="flex flex-col animate-in fade-in slide-in-from-right-8 duration-500">
          <div className="mb-8">
            <h2 className="text-2xl font-bold mb-2 flex items-center gap-2">
              <Building2 className="text-brand h-6 w-6" /> Name your workshop
            </h2>
            <p className="text-muted-foreground">
              We've generated a name for you, but feel free to change it. You can always update this later in settings.
            </p>
          </div>
          <div className="space-y-6">
            <Input
              value={workshopName}
              onChange={(e) => setWorkshopName(e.target.value)}
              className="h-16 text-xl bg-background/50 border-2 focus-visible:ring-brand"
              placeholder="e.g. Acme Auto Repair"
              autoFocus
            />
            <div className="flex justify-between items-center pt-4">
              <Button variant="ghost" onClick={() => setStep("welcome")}>Back</Button>
              <Button 
                size="lg" 
                className="h-12 px-8 rounded-full" 
                disabled={!workshopName.trim()} 
                onClick={() => setStep("sampleData")}
              >
                Continue <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Step 3: Sample Data Choice */}
      {step === "sampleData" && (
        <div className="flex flex-col animate-in fade-in slide-in-from-right-8 duration-500">
          <div className="mb-8 text-center">
            <h2 className="text-2xl font-bold mb-2">How would you like to start?</h2>
            <p className="text-muted-foreground">
              Choose whether to explore with dummy data or start completely fresh.
            </p>
          </div>
          
          <div className="grid gap-4 sm:grid-cols-2 mb-8">
            <button 
              onClick={() => handleLaunch(true)}
              className="group text-left p-6 rounded-2xl border-2 border-transparent bg-brand/5 hover:bg-brand/10 hover:border-brand/30 transition-all focus:outline-none focus:ring-2 focus:ring-brand"
            >
              <div className="mb-4 inline-block rounded-full bg-brand/20 p-3 text-brand">
                <Sparkles className="h-6 w-6" />
              </div>
              <h3 className="font-semibold text-lg mb-2">Explore Demo</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Load sample customers, vehicles, and invoices to see what WRMS Pro looks like when full. (You can delete this later).
              </p>
            </button>

            <button 
              onClick={() => handleLaunch(false)}
              className="group text-left p-6 rounded-2xl border-2 border-border bg-background/50 hover:border-foreground/30 transition-all focus:outline-none focus:ring-2 focus:ring-foreground"
            >
              <div className="mb-4 inline-block rounded-full bg-muted p-3 text-muted-foreground">
                <Wrench className="h-6 w-6" />
              </div>
              <h3 className="font-semibold text-lg mb-2">Clean Slate</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Start with a completely empty database. Best if you are ready to start entering real customer data immediately.
              </p>
            </button>
          </div>

          <div className="flex justify-center">
             <Button variant="ghost" onClick={() => setStep("workshopName")}>Back</Button>
          </div>
        </div>
      )}

      {/* Step 4: Provisioning Loading State */}
      {step === "provisioning" && (
        <div className="flex flex-col items-center justify-center py-12 animate-in fade-in zoom-in-95 duration-500 text-center">
          <div className="relative mb-8">
            <div className="absolute inset-0 rounded-full bg-brand/20 animate-ping" />
            <div className="relative flex h-20 w-20 items-center justify-center rounded-full bg-brand text-brand-foreground shadow-lg">
              <Loader2 className="h-10 w-10 animate-spin" />
            </div>
          </div>
          <h2 className="text-2xl font-bold mb-2">Provisioning Workspace...</h2>
          <p className="text-muted-foreground animate-pulse">
            Setting up <strong>{workshopName}</strong>{loadSampleData ? " and generating sample records" : ""}...
          </p>
          <div className="mt-8 space-y-3 text-sm text-left opacity-70">
            <div className="flex items-center gap-2 text-brand"><CheckCircle2 className="h-4 w-4" /> Creating secure tenant</div>
            <div className="flex items-center gap-2 text-brand"><CheckCircle2 className="h-4 w-4" /> Installing standard templates</div>
            <div className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Configuring dashboard</div>
          </div>
        </div>
      )}
    </div>
  );
}
