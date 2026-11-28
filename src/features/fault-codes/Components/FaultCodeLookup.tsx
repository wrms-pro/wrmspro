'use client'

import { useState, useTransition } from 'react'
import { Search, AlertTriangle, Wrench, CheckCircle2, ChevronRight, Activity } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { DtcCodeEntry } from '../Lib/dtcDictionary'
import { searchDtcDictionary } from '../Lib/dtcDictionary'

export function FaultCodeLookup({ initialCodes }: { initialCodes: DtcCodeEntry[] }) {
  const [query, setQuery] = useState('')
  const [selectedCode, setSelectedCode] = useState<DtcCodeEntry | null>(initialCodes[0] ?? null)
  const [codes, setCodes] = useState<DtcCodeEntry[]>(initialCodes)
  const [isSearching, startTransition] = useTransition()

  const handleSearch = (val: string) => {
    setQuery(val)
    startTransition(() => {
      const results = searchDtcDictionary(val, 50)
      setCodes(results)
      if (
        results.length > 0 &&
        (!selectedCode || !results.some((c) => c.code === selectedCode.code))
      ) {
        setSelectedCode(results[0])
      }
    })
  }

  const getSeverityBadge = (severity: DtcCodeEntry['severity']) => {
    switch (severity) {
      case 'critical':
        return (
          <Badge variant="destructive" className="bg-red-600 text-white">
            Critical
          </Badge>
        )
      case 'high':
        return <Badge className="bg-orange-500 text-white">High</Badge>
      case 'medium':
        return <Badge className="bg-amber-500 text-white">Moderate</Badge>
      default:
        return <Badge variant="secondary">Advisory</Badge>
    }
  }

  const filterBySystem = (sys: string) => {
    if (sys === 'all') return codes
    return codes.filter((c) => c.system.toLowerCase() === sys.toLowerCase())
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold tracking-tight">OBD-II Diagnostic Fault Codes (DTC)</h1>
        <p className="text-muted-foreground">
          Instant generic SAE J2012 / ISO standard fault code directory with symptoms, diagnostic
          causes, and severity ratings.
        </p>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search by code (e.g. P0300, C0035, U0100) or keyword (e.g. misfire, lean, sensor)..."
          value={query}
          onChange={(e) => handleSearch(e.target.value)}
          className="pl-9 h-11 text-base shadow-sm"
        />
      </div>

      <Tabs defaultValue="all" className="w-full">
        <TabsList className="grid grid-cols-5 w-full max-w-2xl mb-4">
          <TabsTrigger value="all">All Systems</TabsTrigger>
          <TabsTrigger value="powertrain">Powertrain (P)</TabsTrigger>
          <TabsTrigger value="chassis">Chassis (C)</TabsTrigger>
          <TabsTrigger value="body">Body (B)</TabsTrigger>
          <TabsTrigger value="network">Network (U)</TabsTrigger>
        </TabsList>

        {['all', 'powertrain', 'chassis', 'body', 'network'].map((sys) => {
          const filtered = filterBySystem(sys)

          return (
            <TabsContent key={sys} value={sys} className="m-0">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Code list panel */}
                <div className="lg:col-span-5 space-y-2 max-h-[640px] overflow-y-auto pr-1">
                  {filtered.length === 0 ? (
                    <Card>
                      <CardContent className="p-8 text-center text-muted-foreground">
                        No diagnostic codes found matching &quot;{query}&quot;.
                      </CardContent>
                    </Card>
                  ) : (
                    filtered.map((item) => (
                      <div
                        key={item.code}
                        onClick={() => setSelectedCode(item)}
                        className={`p-3.5 rounded-lg border transition-all cursor-pointer flex items-center justify-between ${
                          selectedCode?.code === item.code
                            ? 'border-primary bg-primary/5 shadow-sm'
                            : 'border-border/60 hover:border-border hover:bg-muted/30'
                        }`}
                      >
                        <div className="space-y-1 min-w-0 pr-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-sm tracking-wide">
                              {item.code}
                            </span>
                            {getSeverityBadge(item.severity)}
                          </div>
                          <p className="text-sm font-medium truncate">{item.title}</p>
                          <p className="text-xs text-muted-foreground truncate">{item.subsystem}</p>
                        </div>
                        <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                      </div>
                    ))
                  )}
                </div>

                {/* Detail View Panel */}
                <div className="lg:col-span-7">
                  {selectedCode ? (
                    <Card className="shadow-sm border-border/80 sticky top-6">
                      <CardHeader className="pb-4 border-b">
                        <div className="flex items-center justify-between gap-4">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2.5">
                              <span className="font-mono text-2xl font-black text-primary tracking-wider">
                                {selectedCode.code}
                              </span>
                              {getSeverityBadge(selectedCode.severity)}
                              <Badge variant="outline">{selectedCode.system}</Badge>
                            </div>
                            <CardTitle className="text-lg leading-tight mt-1">
                              {selectedCode.title}
                            </CardTitle>
                            <CardDescription>{selectedCode.subsystem}</CardDescription>
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent className="pt-6 space-y-6">
                        <div className="space-y-2">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                            <Activity className="h-4 w-4 text-primary" /> What It Means
                          </h4>
                          <p className="text-sm leading-relaxed text-foreground/90 bg-muted/30 p-3 rounded-md border">
                            {selectedCode.description}
                          </p>
                        </div>

                        <div className="space-y-2">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                            <AlertTriangle className="h-4 w-4 text-amber-500" /> Common Symptoms
                          </h4>
                          <ul className="space-y-1 text-sm">
                            {selectedCode.symptoms.map((s, idx) => (
                              <li key={idx} className="flex items-start gap-2">
                                <span className="text-primary font-bold">•</span>
                                <span>{s}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div className="space-y-2">
                          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                            <Wrench className="h-4 w-4 text-blue-500" /> Typical Causes
                          </h4>
                          <ul className="space-y-1 text-sm">
                            {selectedCode.causes.map((c, idx) => (
                              <li key={idx} className="flex items-start gap-2">
                                <CheckCircle2 className="h-3.5 w-3.5 text-muted-foreground mt-0.5 shrink-0" />
                                <span>{c}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </CardContent>
                    </Card>
                  ) : (
                    <Card>
                      <CardContent className="p-12 text-center text-muted-foreground">
                        Select a diagnostic trouble code to view details.
                      </CardContent>
                    </Card>
                  )}
                </div>
              </div>
            </TabsContent>
          )
        })}
      </Tabs>
    </div>
  )
}
