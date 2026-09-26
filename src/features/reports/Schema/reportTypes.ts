export interface MonthlyRevenue {
  month: string
  revenue: number
  collected: number
  count: number
  partsCost: number
  partsRevenue: number
  partsNetProfit: number
  laborRevenue: number
  netProfit: number
}

export interface RevenueByType {
  type: string
  revenue: number
  count: number
}

export interface RevenueSummary {
  totalRevenue: number
  totalCollected: number
  outstanding: number
  totalCount: number
  totalPartsCost: number
  totalPartsRevenue: number
  totalPartsNetProfit: number
  totalLaborRevenue: number
  netProfit: number
}

export interface RevenueReport {
  monthly: MonthlyRevenue[]
  byType: RevenueByType[]
  summary: RevenueSummary
}

export interface ServiceByStatus {
  status: string
  count: number
}

export interface ServiceByType {
  type: string
  count: number
}

export interface ServiceReport {
  totalServices: number
  byStatus: ServiceByStatus[]
  byType: ServiceByType[]
}

export interface TopCustomer {
  id: string
  name: string
  company: string | null
  totalSpent: number
  serviceCount: number
}

export interface CustomerReport {
  totalCustomers: number
  activeCustomers: number
  topCustomers: TopCustomer[]
}

export interface LowStockPart {
  id: string
  name: string
  partNumber: string | null
  quantity: number
  unit?: string | null
  unitCost: number | null
  sellPrice: number | null
  minQuantity: number | null
}

export interface InventoryReport {
  totalParts: number
  totalItems: number
  totalValue: number
  totalSellValue: number
  lowStock: LowStockPart[]
}

// Enhanced report types

export interface TechnicianMetrics {
  techName: string
  jobCount: number
  totalRevenue: number
  avgRevenue: number
  totalLaborHours: number
  avgHours: number
  /**
   * Hours the clock recorded, against `totalLaborHours` which is what was
   * charged. Null means no clock was used -- not that the job took no time.
   * Rendering "we did not measure" as 0.0 is how a report starts lying.
   */
  workedHours: number | null
  /** Of the worked hours, time spent waiting on parts or on approval. */
  blockedHours: number | null
  /** A clock is still running, so the figure above is still moving. */
  hasRunningClock: boolean
  /**
   * Clocked hours against this technician's own `dailyCapacity`, over the days
   * they actually clocked on. Can exceed 100 -- someone who worked ten hours
   * against an eight-hour day did, and capping it would hide the overtime.
   *
   * Null when there is nothing to divide by: a legacy row keyed on a free-text
   * name with no technician to read a capacity from, or a capacity of zero.
   */
  utilisationPercent: number | null
  /** The denominator behind the percentage, so a reader can see what it is of. */
  daysWorked: number | null
  /**
   * Billed hours over clocked hours, as a percentage. Null when nothing was
   * clocked -- dividing by zero clocked time has no answer, and 0% would be a
   * claim rather than an absence.
   */
  efficiencyPercent: number | null
  /** Distinct jobs with clocked time in the window. Null when nothing was clocked. */
  jobsClocked: number | null
}

export interface TechnicianReport {
  technicians: TechnicianMetrics[]
  totalJobs: number
  totalRevenue: number
  /** Null when no clock was used in the window, for the reason above. */
  totalWorkedHours: number | null
  totalBlockedHours: number | null
}

export interface PartUsage {
  name: string
  partNumber: string | null
  usageCount: number
  totalQuantity: number
  totalRevenue: number
  totalCost: number
  netProfit: number
}

export interface PartsUsageReport {
  parts: PartUsage[]
  totalPartsRevenue: number
  totalPartsCost: number
  totalPartsNetProfit: number
  totalPartsUsed: number
}

export interface DayOfWeekDistribution {
  day: string
  count: number
}

export interface MonthlyTrend {
  month: string
  count: number
  revenue: number
}

export interface ServiceTypeAnalytics {
  type: string
  count: number
  avgValue: number
  avgHours: number
  avgWorkedHours: number | null
  avgBlockedHours: number | null
  hasRunningClock: boolean
}

export interface JobAnalyticsReport {
  avgJobValue: number
  totalJobs: number
  topServiceTypes: ServiceTypeAnalytics[]
  dayOfWeek: DayOfWeekDistribution[]
  monthlyTrend: MonthlyTrend[]
}

export interface RetentionCustomer {
  id: string
  name: string
  company: string | null
  visitCount: number
  totalSpent: number
  avgTimeBetweenVisits: number | null
}

export interface CustomerRetentionReport {
  returningCustomers: number
  newCustomers: number
  totalActive: number
  avgTimeBetweenVisits: number | null
  topReturning: RetentionCustomer[]
}

export interface PastDueInvoice {
  id: string
  invoiceNumber: string | null
  customerName: string
  customerCompany: string | null
  vehicleInfo: string
  totalAmount: number
  amountPaid: number
  amountDue: number
  dueDate: string
  daysPastDue: number
}

export interface PastDueInvoicesReport {
  invoices: PastDueInvoice[]
  summary: {
    totalPastDue: number
    totalAmountDue: number
    totalInvoices: number
    over30: number
    over60: number
    over90: number
  }
}

export interface MonthlyTax {
  month: string
  taxCollected: number
  invoiceCount: number
  taxableAmount: number
}

export interface TaxByRate {
  taxRate: number
  taxCollected: number
  invoiceCount: number
}

export interface TaxReport {
  monthly: MonthlyTax[]
  byRate: TaxByRate[]
  summary: {
    totalTaxCollected: number
    totalTaxableAmount: number
    totalInvoices: number
  }
}

// --- Vehicle Reports ---

export interface VehicleReportSummary {
  totalServices: number
  totalCost: number
  totalPartsUsed: number
  totalLaborHours: number
  repairCount: number
  maintenanceCount: number
  upgradeCount: number
  inspectionCount: number
}

export interface VehicleMonthlyCost {
  month: string
  partsCost: number
  laborCost: number
  totalCost: number
  count: number
}

export interface VehicleServiceTypeBreakdown {
  type: string
  count: number
  totalCost: number
}

export interface VehiclePartUsage {
  name: string
  partNumber: string | null
  quantity: number
  unit?: string | null
  totalCost: number
}

export interface VehicleServiceHistoryItem {
  id: string
  title: string
  type: string
  status: string
  date: string
  totalAmount: number
  partsCount: number
  laborHours: number
  techName: string | null
}

export interface VehicleReportData {
  vehicleInfo: {
    id: string
    year: number
    make: string
    model: string
    vin: string | null
    licensePlate: string | null
    mileage: number
    customerName: string | null
  }
  summary: VehicleReportSummary
  monthlyCosts: VehicleMonthlyCost[]
  serviceTypeBreakdown: VehicleServiceTypeBreakdown[]
  topParts: VehiclePartUsage[]
  serviceHistory: VehicleServiceHistoryItem[]
}
