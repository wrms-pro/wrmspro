export interface UseCaseData {
  slug: string
  title: string
  shortTitle: string
  badge: string
  description: string
  heroIntro: string
  targetAudience: string
  challenges: { problem: string; impact: string }[]
  solutions: { title: string; description: string }[]
  verifiedFeatures: { name: string; detail: string }[]
  workflowSteps: { step: string; title: string; description: string }[]
  screenshots: {
    primary: {
      src: string
      alt: string
      caption: string
      width: number
      height: number
    }
    secondary?: {
      src: string
      alt: string
      caption: string
      width: number
      height: number
    }
  }
  faqs: { q: string; a: string }[]
}

export const USE_CASES: Record<string, UseCaseData> = {
  'independent-mechanics': {
    slug: 'independent-mechanics',
    title: 'WRMS Pro for Independent Mechanics & Mobile Technicians',
    shortTitle: 'Independent Mechanics',
    badge: 'Solo & Mobile Mechanics',
    description:
      'Manage work orders, vehicle history, quick quoting, and instant invoicing from your mobile or tablet. Built for independent workshops and mobile technicians across Australia.',
    heroIntro:
      'As an independent mechanic or mobile technician, you handle the wrenching, customer calls, parts ordering, and paperwork yourself. WRMS Pro eliminates the paperwork grind with a streamlined, mobile-ready workshop management platform that keeps your business running smoothly on the road or in your shop.',
    targetAudience:
      'Independent mechanics, sole proprietors, mobile auto electricians, and owner-operator workshop technicians.',
    challenges: [
      {
        problem: 'Juggling paper job cards and lost notes',
        impact:
          'Time wasted searching for vehicle history, forgotten part numbers, and missed billable labour hours.',
      },
      {
        problem: 'Delayed quoting and slow customer approvals',
        impact:
          'Customers waiting hours for estimates while cars take up valuable hoist time or mobile appointments stall.',
      },
      {
        problem: 'Invoicing after hours instead of getting paid on completion',
        impact:
          'Delayed cash flow, uncollected payments, and weekend hours lost to manual bookkeeping.',
      },
    ],
    solutions: [
      {
        title: 'Mobile-First PWA for Hoist or Van',
        description:
          'Access work orders, customer phone numbers, and vehicle logbooks directly from your phone or tablet with responsive touch controls.',
      },
      {
        title: 'Instant Quote-to-Invoice Conversion',
        description:
          'Build quotes in under two minutes with pre-saved labour rates and parts markup, send via SMS or WhatsApp, and convert to an invoice in a single tap upon approval.',
      },
      {
        title: 'Complete Vehicle History at Your Fingertips',
        description:
          'Look up registration or VIN to see all past jobs, replaced components, odometer readings, and previous technician notes instantly.',
      },
    ],
    verifiedFeatures: [
      {
        name: 'Touch-Optimised Work Orders',
        detail: 'Log labour hours and assign parts directly from mobile or tablet.',
      },
      {
        name: 'Direct Customer Communication',
        detail: 'Send SMS, WhatsApp, and Telegram updates without switching apps.',
      },
      {
        name: 'Real-Time Rego & Vehicle Lookup',
        detail: 'Centralise vehicle profiles, makes, models, VINs, and service logs.',
      },
      {
        name: 'Fast Payment Recording',
        detail: 'Record card, EFTPOS, cash, and bank transfers with instant digital receipts.',
      },
    ],
    workflowSteps: [
      {
        step: '01',
        title: 'Vehicle Check-In',
        description: 'Log registration number, mileage, and customer symptoms on your mobile.',
      },
      {
        step: '02',
        title: 'Quote & Authorisation',
        description:
          'Add parts and labour, then send a secure quote link to the customer for instant mobile approval.',
      },
      {
        step: '03',
        title: 'Job Execution',
        description: 'Track progress on the digital job card, logging extra consumables as needed.',
      },
      {
        step: '04',
        title: 'Invoice & Immediate Payment',
        description:
          'Convert to tax invoice and accept payment on the spot before handing back the keys.',
      },
    ],
    screenshots: {
      primary: {
        src: '/docs/screenshots/workshop/wrms-work-order-detail.webp',
        alt: 'WRMS Pro Work Order Detail view on tablet and desktop',
        caption:
          'Touch-friendly work order showing labour tracking, parts allocation, and customer details.',
        width: 1920,
        height: 1080,
      },
      secondary: {
        src: '/docs/screenshots/billing/wrms-quote-detail.webp',
        alt: 'WRMS Pro Quote Creation and Line Item Pricing',
        caption:
          'Professional quotes with itemised labour, parts markup, and one-click customer SMS delivery.',
        width: 1920,
        height: 1080,
      },
    },
    faqs: [
      {
        q: 'Can I use WRMS Pro on an iPad or Android tablet in my service van?',
        a: 'Yes. WRMS Pro is built as a progressive web app (PWA). It runs smoothly in any mobile or tablet browser without requiring an app store download, giving you full access to jobs, parts, and customer histories anywhere with an internet connection.',
      },
      {
        q: 'How does WRMS Pro handle GST and Australian invoice requirements?',
        a: 'All invoices and quotes are preconfigured for Australian 10% GST compliance. Invoices feature your ABN, itemised GST breakdowns, company contact information, and bank deposit or payment terms.',
      },
      {
        q: 'Does it support sending quotes and invoices via SMS or WhatsApp?',
        a: 'Yes. WRMS Pro natively supports sending secure, tokenised customer portal links via SMS, WhatsApp, and email so customers can inspect estimates and approve work on their phones.',
      },
    ],
  },

  'auto-repair-workshops': {
    slug: 'auto-repair-workshops',
    title: 'WRMS Pro for Auto Repair & Mechanical Workshops',
    shortTitle: 'Auto Repair Workshops',
    badge: 'General Mechanical Workshops',
    description:
      'The complete operating system for automotive workshops. Coordinate technicians, manage work orders, streamline parts purchasing, and keep bays fully booked.',
    heroIntro:
      'Running a busy general mechanical workshop requires tight coordination between service advisors, technicians, and parts suppliers. WRMS Pro connects your front desk to the workshop floor, eliminating communication bottlenecks, misplaced paper job cards, and unrecorded billable hours.',
    targetAudience:
      'General mechanical repair shops, auto diagnostic specialists, brake & clutch workshops, and automotive service centres with 2 to 10 staff.',
    challenges: [
      {
        problem: 'Front desk disconnect from workshop floor',
        impact:
          'Service advisors constantly walking into the workshop to check job status while customers wait on hold.',
      },
      {
        problem: 'Unbilled parts and unlogged labour time',
        impact:
          'Technicians forgetting to write down minor consumables, fluids, and diagnostic hours on paper cards.',
      },
      {
        problem: 'Customer communication phone tag',
        impact:
          'Hours spent calling customers for approvals on additional work found during vehicle teardown.',
      },
    ],
    solutions: [
      {
        title: 'Visual Drag-and-Drop Work Board',
        description:
          'Monitor all jobs across Pending, In Progress, Waiting on Parts, and Completed columns in real time from both the front desk and workshop screens.',
      },
      {
        title: 'Live Parts Consumption & Costing',
        description:
          'Deduct parts from stock as soon as they are assigned to a job card, ensuring correct retail markup and accurate stock counts.',
      },
      {
        title: 'Interactive Customer Portal',
        description:
          'Share a branded digital link where customers can view live job status, review photos of worn components, and approve additional work.',
      },
    ],
    verifiedFeatures: [
      {
        name: 'Live Workshop Kanban Board',
        detail: 'Track job stages and technician allocations with drag-and-drop simplicity.',
      },
      {
        name: 'Automatic Inventory Deduction',
        detail: 'Maintain accurate stock counts as parts are used on active work orders.',
      },
      {
        name: 'Multi-Technician Assignment',
        detail: 'Assign primary mechanics and track individual labour contributions.',
      },
      {
        name: 'Australian Tax & GST Compliance',
        detail: 'Generate ATO-compliant tax invoices with itemised GST and ABN details.',
      },
    ],
    workflowSteps: [
      {
        step: '01',
        title: 'Booking & Drop-Off',
        description: 'Schedule the vehicle into the booking calendar and log customer concerns.',
      },
      {
        step: '02',
        title: 'Inspection & Quoting',
        description:
          'Technician diagnoses issues, adds required parts and labour, and service advisor sends quote.',
      },
      {
        step: '03',
        title: 'Work Board Management',
        description:
          'Move the job card across status columns as parts arrive and repairs are completed.',
      },
      {
        step: '04',
        title: 'Invoicing & Handover',
        description:
          'Generate invoice, send link to customer for mobile payment, and archive complete vehicle record.',
      },
    ],
    screenshots: {
      primary: {
        src: '/docs/screenshots/workshop/wrms-work-board.webp',
        alt: 'WRMS Pro Workshop Work Board Kanban View',
        caption:
          'Real-time drag-and-drop work board showing jobs in progress, waiting on parts, and ready for pickup.',
        width: 1920,
        height: 1080,
      },
      secondary: {
        src: '/docs/screenshots/workshop/wrms-dashboard.webp',
        alt: 'WRMS Pro Workshop KPI Dashboard',
        caption:
          'Executive dashboard tracking revenue, open work orders, vehicle counts, and bay efficiency.',
        width: 1920,
        height: 1080,
      },
    },
    faqs: [
      {
        q: 'Can multiple technicians update the same work order simultaneously?',
        a: 'Yes. WRMS Pro uses a robust database multi-tenant architecture with real-time updates, allowing technicians and service advisors to update job notes and parts without overwriting each other.',
      },
      {
        q: 'Can we customise our labour rates and markup percentages?',
        a: 'Yes. You can define default workshop labour rates, custom technician rates, and tiered markup margins for genuine and aftermarket parts.',
      },
      {
        q: 'How does WRMS Pro handle customer service reminders?',
        a: 'WRMS Pro tracks service intervals by date and odometer reading, allowing you to generate automated service reminders via SMS and email when vehicles are due for routine maintenance.',
      },
    ],
  },

  'multi-bay-workshops': {
    slug: 'multi-bay-workshops',
    title: 'WRMS Pro for Multi-Bay Workshops & High-Capacity Garages',
    shortTitle: 'Multi-Bay Workshops',
    badge: 'Multi-Bay Operations',
    description:
      'Maximize hoist utilisation, balance technician workloads, and prevent bay bottlenecks across 4 to 12+ service bays with intelligent scheduling.',
    heroIntro:
      'In multi-bay operations, bay idle time is lost profit. When a vehicle is stuck on a hoist waiting for parts delivery, an entire bay is out of action. WRMS Pro gives multi-bay workshop managers visibility over every bay, technician, and parts delivery schedule to keep hoists turning and jobs flowing.',
    targetAudience:
      'Multi-bay automotive workshops, high-turnover service centres, transmission & driveline specialists, and tyre & mechanical centres with 4 or more hoists.',
    challenges: [
      {
        problem: 'Hoist bottlenecks and uncoordinated drop-offs',
        impact:
          'Bays tied up with jobs waiting for parts while morning drop-offs crowd the customer carpark.',
      },
      {
        problem: 'Uneven technician workload distribution',
        impact:
          'Senior mechanics overloaded while apprentice technicians experience downtime waiting for instructions.',
      },
      {
        problem: 'Complex supplier purchase tracking',
        impact:
          'Invoices arriving from multiple parts suppliers without matching purchase orders or job numbers.',
      },
    ],
    solutions: [
      {
        title: 'Bay Capacity & Hoist Scheduling',
        description:
          'Visualise bay availability across the working day and schedule jobs according to required equipment, hoists, and diagnostic stations.',
      },
      {
        title: 'Integrated Purchase Order Matching',
        description:
          'Generate purchase orders directly from work orders and verify supplier deliveries before tying up bay time.',
      },
      {
        title: 'Technician Timesheet & Efficiency Tracking',
        description:
          'Track clocked job hours against quoted flat-rate times to measure workshop efficiency and individual technician productivity.',
      },
    ],
    verifiedFeatures: [
      {
        name: 'Bay & Resource Allocation',
        detail: 'Assign jobs to specific hoists, bays, and qualified technicians.',
      },
      {
        name: 'Technician Timesheets & Clocking',
        detail: 'Log actual billable time versus estimated job duration.',
      },
      {
        name: 'Purchase Order Tracking',
        detail: 'Track partial and full parts deliveries against specific job numbers.',
      },
      {
        name: 'Multi-User Concurrency',
        detail:
          'Enable multiple service writers and workshop controllers to operate simultaneously.',
      },
    ],
    workflowSteps: [
      {
        step: '01',
        title: 'Bay Capacity Planning',
        description: 'Review weekly hoist schedule and assign upcoming drop-offs to specific bays.',
      },
      {
        step: '02',
        title: 'Parts Pre-Allocation',
        description: 'Order required filters, fluids, and parts beforehand via purchase orders.',
      },
      {
        step: '03',
        title: 'Hoist Dispatch & Timer',
        description: 'Move car onto the hoist and start technician clocking on the job card.',
      },
      {
        step: '04',
        title: 'Quality Control & Handover',
        description:
          'Complete final sign-off inspection, mark bay clear, and trigger pickup notification.',
      },
    ],
    screenshots: {
      primary: {
        src: '/docs/screenshots/workshop/wrms-timesheets-overview.webp',
        alt: 'WRMS Pro Timesheets and Labour Efficiency Overview',
        caption:
          'Track technician hours, billable labour, and workshop productivity across all active bays.',
        width: 1920,
        height: 1080,
      },
      secondary: {
        src: '/docs/screenshots/workshop/wrms-work-orders-list.webp',
        alt: 'WRMS Pro Filterable Work Orders List View',
        caption:
          'High-density work order table with real-time status filtering by bay, technician, and priority.',
        width: 1920,
        height: 1080,
      },
    },
    faqs: [
      {
        q: 'Does WRMS Pro support tracking billable versus unbillable technician hours?',
        a: 'Yes. WRMS Pro includes comprehensive timesheet management that captures billable hours assigned to work orders alongside general workshop hours for accurate productivity reporting.',
      },
      {
        q: 'Can we create purchase orders for parts across multiple suppliers?',
        a: 'Yes. You can generate purchase orders for specific suppliers, track partial deliveries when only some items arrive, and automatically add costs directly to the customer work order.',
      },
      {
        q: 'How many concurrent users are supported?',
        a: 'The Team plan supports 10 users and Large supports 25 users (with additional users available), allowing all your service advisors, technicians, and storemen to collaborate without seat conflicts.',
      },
    ],
  },

  'large-service-centres': {
    slug: 'large-service-centres',
    title: 'WRMS Pro for Large Service Centres & Multi-Location Groups',
    shortTitle: 'Large Service Centres',
    badge: 'Enterprise & Multi-Location',
    description:
      'Enterprise-grade multi-tenancy, granular role-based access control, and group-wide reporting for large dealerships, regional centres, and workshop chains.',
    heroIntro:
      'Large service centres and multi-location automotive groups require enterprise security, role segregation, and consolidated operational oversight. WRMS Pro delivers multi-organisation architecture, comprehensive audit logging, and role-based permissions designed to scale across multiple locations.',
    targetAudience:
      'Large automotive service centres, multi-site workshop franchises, commercial vehicle repair facilities, and council or corporate fleet centres.',
    challenges: [
      {
        problem: 'Data bleeding between workshop locations',
        impact:
          'Staff accidentally viewing or modifying records belonging to other branches or franchise locations.',
      },
      {
        problem: 'Lack of granular permission controls',
        impact:
          'Apprentices or desk staff seeing confidential financial margins, hourly cost rates, or accounting exports.',
      },
      {
        problem: 'Scattered financial reporting across sites',
        impact:
          'Inability to get real-time consolidated figures for parts turnover, labour efficiency, and outstanding receivables.',
      },
    ],
    solutions: [
      {
        title: 'Multi-Organisation Tenant Architecture',
        description:
          'Keep each branch completely isolated with strict database multi-tenancy, while allowing regional directors to switch organisations seamlessly.',
      },
      {
        title: 'Role-Based Access Control (RBAC)',
        description:
          'Assign fine-grained roles (Owner, Manager, Technician, Front Desk) to enforce who can view financial reports, alter prices, or approve discounts.',
      },
      {
        title: 'Executive Financial & Operational Analytics',
        description:
          'Generate cross-organisation reports on revenue, average job value, technician efficiency, and inventory valuation.',
      },
    ],
    verifiedFeatures: [
      {
        name: 'Multi-Organisation Management',
        detail: 'Manage multiple workshop entities under one unified subscription account.',
      },
      {
        name: 'Granular RBAC Security',
        detail:
          'Enforce strict role permissions across technicians, service writers, and managers.',
      },
      {
        name: 'Executive Reporting & Analytics',
        detail: 'Export detailed financial and operational CSV/PDF reports for head office.',
      },
      {
        name: 'Centralised Security Auditing',
        detail: 'Track logins, price overrides, and sensitive data modifications.',
      },
    ],
    workflowSteps: [
      {
        step: '01',
        title: 'Location Provisioning',
        description:
          'Configure separate workshop organisations with local tax settings, address, and staff accounts.',
      },
      {
        step: '02',
        title: 'Role & Permission Setup',
        description: 'Assign roles to technicians, service advisors, and financial controllers.',
      },
      {
        step: '03',
        title: 'Standardised Workflow Execution',
        description: 'All locations follow uniform inspection, quoting, and job-card standards.',
      },
      {
        step: '04',
        title: 'Consolidated Performance Review',
        description:
          'Review group-wide dashboards for revenue, labour recovery, and parts margins.',
      },
    ],
    screenshots: {
      primary: {
        src: '/docs/screenshots/workshop/wrms-reports.webp',
        alt: 'WRMS Pro Executive Reporting & Financial Analytics',
        caption:
          'Comprehensive reporting on workshop revenue, technician efficiency, invoice statuses, and parts turnover.',
        width: 1920,
        height: 1080,
      },
      secondary: {
        src: '/docs/screenshots/administration/wrms-team.webp',
        alt: 'WRMS Pro Team and Role-Based Access Control',
        caption:
          'Granular team management with role-based permissions and multi-organisation switching.',
        width: 1920,
        height: 1080,
      },
    },
    faqs: [
      {
        q: 'Can we manage multiple workshops with different ABNs under one WRMS Pro account?',
        a: 'Yes. The Team and Large plans support multiple organisations. Each organisation has its own separate ABN, business address, invoice templates, customer records, and inventory catalogue.',
      },
      {
        q: 'What role options are available for staff members?',
        a: 'WRMS Pro provides pre-configured roles including Owner, Admin, Manager, Service Advisor, and Technician, ensuring technicians only see what they need on the floor without exposing financial ledgers.',
      },
      {
        q: 'Can our data be hosted on Australian infrastructure for compliance?',
        a: 'Yes. WRMS Pro is hosted natively in AWS Sydney (ap-southeast-2), ensuring all customer and business data remains strictly governed by Australian privacy laws and data residency standards.',
      },
    ],
  },

  'tyre-shops': {
    slug: 'tyre-shops',
    title: 'WRMS Pro for Tyre Shops & Wheel Alignment Specialists',
    shortTitle: 'Tyre & Wheel Shops',
    badge: 'Tyre & Fitment Centres',
    description:
      'Speed up tyre counter sales, track tyre sizes and patterns across warehouse racks, and get customers back on the road in minutes.',
    heroIntro:
      'Tyre shops and wheel alignment fitment centres operate at high velocity. Customers want rapid tyre quotes, quick fitment turnaround, and immediate payment. WRMS Pro gives tyre specialists fast counter sale invoicing, streamlined tyre dimension tracking, and quick payment processing.',
    targetAudience:
      'Tyre retail shops, wheel alignment specialists, puncture repair centres, and high-turnover tyre fitment bays.',
    challenges: [
      {
        problem: 'Slow counter sale checkout during peak morning hours',
        impact:
          'Customers queueing at the counter while staff navigate clunky traditional accounting software to write an invoice.',
      },
      {
        problem: 'Searching for specific tyre dimensions and brands',
        impact:
          'Confusion over in-stock tyre sizes (width, profile, rim diameter) versus orders needed from distributors.',
      },
      {
        problem: 'Tracking wheel alignment and disposal fees',
        impact:
          'Staff omitting environmental tyre disposal fees or alignment add-ons from final bills.',
      },
    ],
    solutions: [
      {
        title: 'Rapid Counter Sale Invoicing',
        description:
          'Create a walk-in counter sale with tyre line items, tyre disposal levies, and fitting charges in seconds without requiring full vehicle drop-off workflows.',
      },
      {
        title: 'Dimension & Brand Inventory Search',
        description:
          'Filter parts by part number, dimensions (e.g. 225/45R17), brand, and warehouse shelf location instantly.',
      },
      {
        title: 'One-Click EFTPOS & Digital Payments',
        description:
          'Record payment immediately via card, cash, or Stripe checkout link, with receipt sent directly to the customer’s mobile.',
      },
    ],
    verifiedFeatures: [
      {
        name: 'Fast Counter Sales',
        detail: 'Produce retail invoices in seconds for walk-in tyre sales and punctures.',
      },
      {
        name: 'Tyre Dimension & SKU Lookup',
        detail: 'Search inventory instantly by width, aspect ratio, rim size, and pattern.',
      },
      {
        name: 'Environmental Levy Line Items',
        detail: 'Pre-configure standard tyre disposal fees and fitment charges.',
      },
      {
        name: 'Instant Digital Receipts',
        detail: 'Send tax receipts via SMS and WhatsApp directly from the register.',
      },
    ],
    workflowSteps: [
      {
        step: '01',
        title: 'Tyre Lookup',
        description:
          'Search inventory by size (e.g. 205/55R16) or brand and quote pricing including fitting.',
      },
      {
        step: '02',
        title: 'Fitment Job Card',
        description: 'Generate a swift work order assigning tyre replacement and wheel balancing.',
      },
      {
        step: '03',
        title: 'Fitting & Alignment Check',
        description: 'Technicians fit tyres and log wheel alignment results to the job record.',
      },
      {
        step: '04',
        title: 'Instant Tap & Pay',
        description: 'Ring up invoice at the counter, accept payment, and SMS the receipt.',
      },
    ],
    screenshots: {
      primary: {
        src: '/docs/screenshots/billing/wrms-record-payment.webp',
        alt: 'WRMS Pro Record Payment and Counter Checkout',
        caption:
          'Rapid payment recording supporting card, EFTPOS, cash, and digital links with instant receipt generation.',
        width: 1920,
        height: 1080,
      },
      secondary: {
        src: '/docs/screenshots/inventory/wrms-inventory-overview.webp',
        alt: 'WRMS Pro Inventory and Parts Overview',
        caption:
          'Comprehensive inventory list with stock levels, reorder points, cost prices, and retail markups.',
        width: 1920,
        height: 1080,
      },
    },
    faqs: [
      {
        q: 'Can we create invoices for walk-in tyre sales without booking a full service?',
        a: 'Yes. WRMS Pro has a dedicated Counter Sale mode that lets you create an invoice on the spot for retail tyres, batteries, or wiper blades without having to create an extensive workshop repair order.',
      },
      {
        q: 'Can we set up standard package pricing for tyre fitting and wheel alignments?',
        a: 'Yes. You can save standard service line items (e.g., Four Tyre Fit & Balance + Alignment) with fixed pricing to insert into quotes and invoices with a single click.',
      },
      {
        q: 'Does WRMS Pro notify us when tyre stock falls below minimum levels?',
        a: 'Yes. Each inventory item has a configurable reorder threshold. WRMS Pro highlights low-stock items automatically so you can order replacements before you run out.',
      },
    ],
  },

  'parts-inventory-management': {
    slug: 'parts-inventory-management',
    title: 'WRMS Pro for Workshop Parts & Inventory Control',
    shortTitle: 'Parts & Inventory',
    badge: 'Inventory & Procurement',
    description:
      'Control workshop stock, stop parts walking out without being billed, automate supplier purchase orders, and protect your parts margins.',
    heroIntro:
      'Parts and consumables represent a major share of workshop revenue, yet they are the number one source of unbilled leakage. Parts taken off shelves without being added to job cards eat directly into your profits. WRMS Pro delivers tight inventory tracking, barcode and part-number search, automated reorder alerts, and purchase order tracking.',
    targetAudience:
      'Parts managers, workshop storemen, parts distributors, and workshop owners looking to eliminate inventory leakage.',
    challenges: [
      {
        problem: 'Parts taken from store shelves unbilled',
        impact:
          'Mechanics grabbing filters, spark plugs, or oils without writing them on paper job cards, leaving the shop to absorb the cost.',
      },
      {
        problem: 'Unexpected stockouts during active jobs',
        impact:
          'Finding an empty shelf when a vehicle is already disassembled on the hoist, causing delays and unhappy customers.',
      },
      {
        problem: 'Supplier price increases eating margins',
        impact:
          'Selling parts at outdated retail prices after wholesale costs have risen, destroying profit margins.',
      },
    ],
    solutions: [
      {
        title: 'Real-Time Job Allocation & Stock Deductions',
        description:
          'When a part is selected on a work order, it is immediately reserved and deducted from inventory, preventing duplicate allocations.',
      },
      {
        title: 'Purchase Order Management with Partial Deliveries',
        description:
          'Create supplier purchase orders, receive shipments in full or part, and automatically adjust stock levels and cost prices.',
      },
      {
        title: 'Configurable Reorder Points & Alerts',
        description:
          'Set minimum quantity thresholds on fast-moving filters, brake pads, and fluids so you receive reorder reminders before running dry.',
      },
    ],
    verifiedFeatures: [
      {
        name: 'Live Stock Level Tracking',
        detail: 'Monitor on-hand, allocated, and available quantities in real time.',
      },
      {
        name: 'Purchase Orders & Supplier Invoices',
        detail: 'Manage POs with partial delivery receipts and backorder tracking.',
      },
      {
        name: 'Cost Price & Margin Protection',
        detail:
          'Automatically calculate retail selling prices based on target gross margin percentages.',
      },
      {
        name: 'Bin and Shelf Location Labels',
        detail:
          'Organise warehouse and workshop shelves with bin tags for fast technician retrieval.',
      },
    ],
    workflowSteps: [
      {
        step: '01',
        title: 'Stock Receipting',
        description:
          'Receive supplier delivery against purchase order and update on-hand stock and buy prices.',
      },
      {
        step: '02',
        title: 'Work Order Allocation',
        description:
          'Technician selects part on the digital job card; stock automatically decrements.',
      },
      {
        step: '03',
        title: 'Threshold Monitoring',
        description: 'System alerts storeman when fast-moving items reach minimum reorder levels.',
      },
      {
        step: '04',
        title: 'Inventory Reconciliation',
        description:
          'Run stock valuation and inventory movement reports for tax and accounting audits.',
      },
    ],
    screenshots: {
      primary: {
        src: '/docs/screenshots/inventory/wrms-part-detail.webp',
        alt: 'WRMS Pro Part Detail and Pricing Configuration',
        caption:
          'Detailed part view showing SKU, bin location, stock levels, wholesale cost, and markup rates.',
        width: 1920,
        height: 1080,
      },
      secondary: {
        src: '/docs/screenshots/inventory/wrms-purchase-order-partial.webp',
        alt: 'WRMS Pro Purchase Order with Partial Delivery Support',
        caption:
          'Purchase order interface managing supplier lines, received quantities, and backorder items.',
        width: 1920,
        height: 1080,
      },
    },
    faqs: [
      {
        q: 'Can we import our existing parts catalogue from a CSV or Excel spreadsheet?',
        a: 'Yes. WRMS Pro supports importing parts catalogues via CSV, including part numbers, descriptions, bin locations, cost prices, and initial stock quantities.',
      },
      {
        q: 'How does WRMS Pro handle partial deliveries from suppliers?',
        a: 'When an order arrives with missing backordered items, you can mark received quantities. WRMS Pro updates your stock count for received items while keeping the purchase order open for the balance.',
      },
      {
        q: 'Can we track different markup formulas for genuine vs aftermarket parts?',
        a: 'Yes. You can assign default markup percentages across different categories or override markup on individual parts to safeguard profit margins.',
      },
    ],
  },

  'fleet-maintenance': {
    slug: 'fleet-maintenance',
    title: 'WRMS Pro for Fleet Maintenance & Commercial Fleet Servicing',
    shortTitle: 'Fleet Maintenance',
    badge: 'Fleet Servicing',
    description:
      'Manage corporate fleets, commercial van maintenance, scheduled inspection cycles, and consolidated fleet billing under one unified platform.',
    heroIntro:
      'Commercial fleet clients demand strict preventative maintenance, rapid turnaround, and transparent monthly consolidated billing. WRMS Pro simplifies fleet operations by linking multiple vehicles to parent corporate accounts, tracking odometer service intervals, and generating consolidated account statements.',
    targetAudience:
      'Commercial fleet maintenance contractors, transport workshops, council workshops, and mechanical workshops servicing courier, trade, and taxi fleets.',
    challenges: [
      {
        problem: 'Managing dozens of vehicles under one fleet company',
        impact:
          'Confusion over which vehicle belongs to which fleet manager, resulting in misallocated invoices and delayed payments.',
      },
      {
        problem: 'Missed scheduled inspection intervals',
        impact:
          'Commercial vehicles missing mandatory safety inspections or logbook servicing, voiding fleet warranties and creating safety hazards.',
      },
      {
        problem: 'Scattered billing across multiple invoices',
        impact:
          'Corporate fleet accountants refusing to pay individual tickets without consolidated purchase order references and monthly summaries.',
      },
    ],
    solutions: [
      {
        title: 'Parent-Company Fleet Accounts',
        description:
          'Link unlimited vehicles to a single fleet customer account, allowing drivers to check in while invoicing flows to the central corporate office.',
      },
      {
        title: 'Odometer & Calendar Maintenance Tracking',
        description:
          'Track fleet mileage history and trigger automated service reminders when vehicles are due for servicing.',
      },
      {
        title: 'Consolidated Fleet Invoicing & Shareable Links',
        description:
          'Group multiple work orders into clear tax invoices with customer PO numbers and send secure digital payment and statement links.',
      },
    ],
    verifiedFeatures: [
      {
        name: 'Corporate Account Linking',
        detail: 'Group dozens of vehicles under a single billing organisation.',
      },
      {
        name: 'Odometer & Service Interval Logs',
        detail: 'Keep an unbroken digital logbook for compliance and fleet audits.',
      },
      {
        name: 'Custom PO Number Recording',
        detail: 'Capture fleet customer purchase order numbers on every work order.',
      },
      {
        name: 'Shared Customer Invoices',
        detail: 'Send live invoice and statement links viewable on any device.',
      },
    ],
    workflowSteps: [
      {
        step: '01',
        title: 'Fleet Fleet Profiling',
        description:
          'Register the corporate entity and attach company vehicles, VINs, and internal asset tags.',
      },
      {
        step: '02',
        title: 'Driver Drop-Off',
        description:
          'Driver drops vehicle off; service advisor records odometer and attaches fleet PO number.',
      },
      {
        step: '03',
        title: 'Inspection & Repair',
        description: 'Technicians execute fleet-specified checklist and log replaced components.',
      },
      {
        step: '04',
        title: 'Corporate Billing Dispatch',
        description:
          'Invoice is dispatched directly to corporate accounts with full itemised breakdown.',
      },
    ],
    screenshots: {
      primary: {
        src: '/docs/screenshots/workshop/wrms-vehicle-detail.webp',
        alt: 'WRMS Pro Vehicle Profile and Service History',
        caption:
          'Comprehensive vehicle record showing VIN, odometer logs, attached fleet company, and complete repair history.',
        width: 1920,
        height: 1080,
      },
      secondary: {
        src: '/docs/screenshots/billing/wrms-share-invoice.webp',
        alt: 'WRMS Pro Shareable Customer Invoice',
        caption:
          'Secure online invoice sharing with PO references, itemised GST, and live payment status.',
        width: 1920,
        height: 1080,
      },
    },
    faqs: [
      {
        q: 'Can a single corporate client have 50 or 100 vehicles in WRMS Pro?',
        a: 'Yes. There is no limit to the number of vehicles that can be associated with a customer account. You can filter and search by registration, VIN, or internal fleet unit number.',
      },
      {
        q: 'Can we record specific corporate purchase order (PO) numbers on each job?',
        a: 'Yes. Every work order and invoice includes dedicated fields for customer reference and PO numbers to ensure commercial invoice approval without payment delays.',
      },
      {
        q: 'Can fleet managers review their vehicles’ historical invoices online?',
        a: 'Yes. With the WRMS Pro Customer Portal, fleet managers can view all active and historical invoices and service histories across their entire vehicle fleet.',
      },
    ],
  },

  'customer-management': {
    slug: 'customer-management',
    title: 'WRMS Pro for Automotive Customer Management & CRM',
    shortTitle: 'Customer Management',
    badge: 'Customer Experience & CRM',
    description:
      'Build lasting customer loyalty with transparent digital quotes, real-time messaging, self-service online booking, and a dedicated customer portal.',
    heroIntro:
      'Modern motorists expect the same digital convenience from their mechanic that they get from banks and rideshare apps. Calling customers for approval and leaving voicemails is a relic of the past. WRMS Pro provides an integrated Customer Experience suite featuring SMS/WhatsApp updates, an interactive Customer Portal, and online booking.',
    targetAudience:
      'Customer-focused workshops, prestige vehicle specialists, and workshops looking to increase repeat business and customer retention.',
    challenges: [
      {
        problem: 'Customer skepticism over repair costs',
        impact:
          'Customers suspecting hidden charges when quotes are delivered verbally over the phone without written details.',
      },
      {
        problem: 'Endless phone tag for approvals',
        impact:
          'Work grinding to a halt while service advisors wait for customers to return phone calls during their workdays.',
      },
      {
        problem: 'Lost customer contact details and notes',
        impact:
          'Staff unable to recall previous conversations or customer preferences when they return for next year’s service.',
      },
    ],
    solutions: [
      {
        title: 'Passwordless Customer Portal',
        description:
          'Send customers a secure magic link where they can view vehicle history, review quotes, track job progress, and download invoices without creating passwords.',
      },
      {
        title: 'Omnichannel Messaging (SMS, WhatsApp, Email)',
        description:
          'Send automatic notifications when cars are checked in, quotes are ready, and jobs are completed via the customer’s preferred channel.',
      },
      {
        title: 'Integrated Self-Service Online Booking',
        description:
          'Let customers request service appointments from your website 24/7 directly into your workshop review queue.',
      },
    ],
    verifiedFeatures: [
      {
        name: 'Customer Self-Service Portal',
        detail: 'Give customers instant access to invoices, quotes, and service records.',
      },
      {
        name: 'SMS & WhatsApp Integrations',
        detail: 'Trigger automated messages on status updates and service completions.',
      },
      {
        name: 'Online Booking Widget',
        detail: 'Capture service requests directly from your website day or night.',
      },
      {
        name: 'Customer Communication Logs',
        detail: 'Track all sent emails, SMS reminders, and quote views in one timeline.',
      },
    ],
    workflowSteps: [
      {
        step: '01',
        title: 'Digital Booking',
        description:
          'Customer books online or checks in at the front desk with instant SMS confirmation.',
      },
      {
        step: '02',
        title: 'Live Job Updates',
        description:
          'Customer receives notifications as their vehicle moves from inspection to repair.',
      },
      {
        step: '03',
        title: 'One-Tap Mobile Approval',
        description: 'Customer reviews itemised estimate on their phone and clicks approve.',
      },
      {
        step: '04',
        title: 'Ready for Pickup Notification',
        description: 'System sends pickup notice with link to review and pay invoice online.',
      },
    ],
    screenshots: {
      primary: {
        src: '/docs/screenshots/customer-experience/wrms-portal-dashboard.webp',
        alt: 'WRMS Pro Customer Portal Dashboard',
        caption:
          'Clean, customer-facing portal showing active vehicles, open quotes, and downloadable tax invoices.',
        width: 1920,
        height: 1080,
      },
      secondary: {
        src: '/docs/screenshots/workshop/wrms-customer-detail.webp',
        alt: 'WRMS Pro Workshop CRM Customer Detail Profile',
        caption:
          'Internal CRM profile showing customer contact details, all registered vehicles, and billing history.',
        width: 1920,
        height: 1080,
      },
    },
    faqs: [
      {
        q: 'Do customers need to create a username and password to use the portal?',
        a: 'No. WRMS Pro uses secure tokenised magic links sent via SMS or email. Customers click the link and access their quotes, job progress, and invoices securely without remembering passwords.',
      },
      {
        q: 'Can customers request appointments outside of business hours?',
        a: 'Yes. The online booking module allows customers to book 24/7. New requests land directly on your review board for service advisors to confirm and schedule into open bay slots.',
      },
      {
        q: 'Does WRMS Pro store past communication records?',
        a: 'Yes. Every sent message, quote delivery, and customer approval is timestamped and logged against the customer and vehicle record for auditability.',
      },
    ],
  },

  'servicing-inspections': {
    slug: 'servicing-inspections',
    title: 'WRMS Pro for Vehicle Servicing & Digital Inspections',
    shortTitle: 'Servicing & Inspections',
    badge: 'Inspections & Checklists',
    description:
      'Standardise logbook servicing, run digital vehicle inspections with photos, and convert inspection findings into approved quotes with one click.',
    heroIntro:
      'Standardised vehicle inspections build customer trust and uncover valuable preventative maintenance work. Paper inspection sheets are easily damaged, messy, and lack visual proof. WRMS Pro empowers technicians to perform digital vehicle inspections directly on tablets, capturing photos of worn components and converting needed repairs into approved quotes.',
    targetAudience:
      'Logbook servicing workshops, safety inspection stations, roadworthy certifiers, and preventative maintenance mechanics.',
    challenges: [
      {
        problem: 'Customer distrust of recommended repairs',
        impact:
          'Customers declining vital brake or suspension repairs because they cannot see the wear and tear described verbally.',
      },
      {
        problem: 'Inconsistent inspection quality across technicians',
        impact:
          'Junior mechanics missing checklist items while senior technicians use ad-hoc paper notes.',
      },
      {
        problem: 'Double-handling from paper inspection to computer quote',
        impact:
          'Service advisors spending hours retyping handwritten inspection notes into billing software.',
      },
    ],
    solutions: [
      {
        title: 'Digital Checklist Forms with Traffic-Light Ratings',
        description:
          'Standardise vehicle checkovers with intuitive Green (Pass), Amber (Monitor), and Red (Immediate Attention) ratings.',
      },
      {
        title: 'Photo & Note Capture in the Bay',
        description:
          'Attach high-resolution photos of leaking seals, worn brake pads, or damaged tyres directly to specific inspection line items.',
      },
      {
        title: 'One-Click Conversion to Quotation',
        description:
          'Convert any flagged amber or red inspection findings directly into an itemised customer quote without retyping.',
      },
    ],
    verifiedFeatures: [
      {
        name: 'Standardised Digital Checklists',
        detail: 'Uniform inspection templates covering steering, suspension, brakes, and fluids.',
      },
      {
        name: 'Visual Condition Ratings',
        detail: 'Clear Green/Amber/Red indicators for customer clarity.',
      },
      {
        name: 'One-Click Quote Builder',
        detail: 'Push identified defects straight into a quote with parts and labour.',
      },
      {
        name: 'Automated Service Interval Tracking',
        detail: 'Calculate next service due dates based on odometer logs.',
      },
    ],
    workflowSteps: [
      {
        step: '01',
        title: 'Inspection Checklist Selection',
        description: 'Technician opens the digital inspection template on their workshop tablet.',
      },
      {
        step: '02',
        title: 'Bay Inspection & Photo Evidence',
        description: 'Record component conditions and snap photos of worn or defective parts.',
      },
      {
        step: '03',
        title: 'One-Click Quote Generation',
        description:
          'Convert required items into an estimate and send to customer with photo attachments.',
      },
      {
        step: '04',
        title: 'Work Completion & Logbook Update',
        description:
          'Complete approved repairs, record new odometer reading, and print logbook certificate.',
      },
    ],
    screenshots: {
      primary: {
        src: '/docs/screenshots/workshop/wrms-work-order-detail.webp',
        alt: 'WRMS Pro Work Order Inspection and Repair Details',
        caption:
          'Inspection findings and repair line items organised on a single clear digital job card.',
        width: 1920,
        height: 1080,
      },
      secondary: {
        src: '/docs/screenshots/customer-experience/wrms-inspection-reminder.webp',
        alt: 'WRMS Pro Automated Service and Inspection Reminders',
        caption:
          'Automated service and inspection reminder workflow tracking mileage and calendar intervals.',
        width: 1920,
        height: 1080,
      },
    },
    faqs: [
      {
        q: 'Can technicians take photos with their phone or tablet camera and attach them to the job?',
        a: 'Yes. The mobile interface allows technicians to take photos directly from their device camera and attach them immediately to inspection items or job notes.',
      },
      {
        q: 'Can customers view the inspection findings on their phone?',
        a: 'Yes. When you send the customer their quote via SMS or portal link, they can inspect the itemised findings and photos, dramatically increasing quote approval rates.',
      },
      {
        q: 'Does WRMS Pro calculate when the next service is due?',
        a: 'Yes. WRMS Pro records the current odometer reading and calculated interval (e.g. 6 months or 10,000 km) to automatically queue up next service reminders.',
      },
    ],
  },

  'billing-invoicing': {
    slug: 'billing-invoicing',
    title: 'WRMS Pro for Workshop Billing, Invoicing & Payments',
    shortTitle: 'Billing & Invoicing',
    badge: 'Finance & Payments',
    description:
      'Fast Australian GST-compliant tax invoicing, online Stripe card payments, instant receipting, and clean accounting exports to get your workshop paid faster.',
    heroIntro:
      'Cash flow is the lifeblood of any automotive repair workshop. Spending evenings retyping paper receipts or waiting weeks for customer checks damages your business. WRMS Pro provides fast, accurate Australian GST-compliant invoicing, integrated online payments, and deposit management to ensure you get paid promptly.',
    targetAudience:
      'Workshop owners, business managers, bookkeepers, and service advisors responsible for daily billing and cash flow.',
    challenges: [
      {
        problem: 'Late payments and chasing outstanding invoices',
        impact:
          'Thousands of dollars tied up in unpaid customer balances, draining working capital.',
      },
      {
        problem: 'Invoicing errors and incorrect GST calculations',
        impact:
          'Costly accounting adjustments and tax reconciliation headaches at quarter-end BAS time.',
      },
      {
        problem: 'Disconnected payment methods and manual reconciliation',
        impact:
          'Staff entering payments manually into EFTPOS machines without matching records in the workshop management system.',
      },
    ],
    solutions: [
      {
        title: 'ATO-Compliant Australian Tax Invoices',
        description:
          'Generate professional tax invoices featuring your ABN, itemised parts, labour hours, and exact 10% GST calculations in one click.',
      },
      {
        title: 'Integrated Online & Mobile Card Payments',
        description:
          'Customers can pay their invoices online using credit or debit cards via secure Stripe links before picking up their vehicle.',
      },
      {
        title: 'Deposit & Partial Payment Management',
        description:
          'Collect deposits upfront on high-cost parts or major engine rebuilds, with automatic balance calculations on final handover.',
      },
    ],
    verifiedFeatures: [
      {
        name: 'One-Click Invoice Conversion',
        detail: 'Convert completed work orders into formal tax invoices instantly.',
      },
      {
        name: 'Stripe Online Payment Links',
        detail: 'Accept Apple Pay, Google Pay, and major credit cards securely.',
      },
      {
        name: 'Split & Partial Payments',
        detail: 'Record split payments between cash, EFTPOS, and bank transfer.',
      },
      {
        name: 'Accounting Export & Ledgers',
        detail: 'Export revenue, tax collections, and payments for easy BAS reporting.',
      },
    ],
    workflowSteps: [
      {
        step: '01',
        title: 'Work Order Finalisation',
        description:
          'Technician completes work card; service writer confirms all labour and parts line items.',
      },
      {
        step: '02',
        title: 'Invoice Generation',
        description: 'Click Convert to Invoice to generate ATO-compliant tax invoice with 10% GST.',
      },
      {
        step: '03',
        title: 'Payment Collection',
        description: 'Process payment at the counter or send secure SMS payment link to customer.',
      },
      {
        step: '04',
        title: 'Digital Receipt & Reconciliation',
        description:
          'Send digital tax receipt; system logs transaction into financial audit register.',
      },
    ],
    screenshots: {
      primary: {
        src: '/docs/screenshots/billing/wrms-share-invoice.webp',
        alt: 'WRMS Pro ATO-Compliant Tax Invoice and Customer Share Link',
        caption:
          'Australian GST-compliant tax invoice with itemised labour, parts, ABN, and digital payment options.',
        width: 1920,
        height: 1080,
      },
      secondary: {
        src: '/docs/screenshots/billing/wrms-record-payment.webp',
        alt: 'WRMS Pro Payment Recording and Reconciliation',
        caption:
          'Record payment method, transaction notes, and partial payments with real-time balance tracking.',
        width: 1920,
        height: 1080,
      },
    },
    faqs: [
      {
        q: 'Are WRMS Pro invoices compliant with Australian Tax Office (ATO) requirements?',
        a: 'Yes. Invoices meet all ATO tax invoice requirements, displaying the words Tax Invoice, your registered business name, ABN, invoice date, itemised descriptions, and clear 10% GST totals.',
      },
      {
        q: 'Can customers pay their invoice directly from their smartphone?',
        a: 'Yes. WRMS Pro provides a secure shareable invoice link. When customers open it on their phone, they can pay immediately via card or review direct bank transfer details.',
      },
      {
        q: 'Can we record deposits when ordering expensive genuine parts?',
        a: 'Yes. WRMS Pro allows you to record initial deposit payments against quotes or work orders. The deposit is automatically credited against the final invoice balance.',
      },
    ],
  },
}

export const ALL_USE_CASES = Object.values(USE_CASES)
