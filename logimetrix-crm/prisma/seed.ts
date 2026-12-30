import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const db = new PrismaClient();

async function main() {
  console.log("Seeding Logimetrix CRM...");

  // Roles
  const adminRole = await db.role.upsert({
    where: { name: "Administrator" },
    update: {},
    create: {
      name: "Administrator",
      description: "Full access to all CRM modules and setup",
      permissions: JSON.stringify({}),
    },
  });

  const salesRole = await db.role.upsert({
    where: { name: "Sales Executive" },
    update: {},
    create: {
      name: "Sales Executive",
      description: "Manage leads, customers, proposals, estimates, and tasks",
      permissions: JSON.stringify({
        leads: { view: true, create: true, edit: true, delete: false },
        customers: { view: true, create: true, edit: true, delete: false },
        sales: { view: true, create: true, edit: true, delete: false },
        tasks: { view: true, create: true, edit: true, delete: true },
        projects: { view: true, create: false, edit: false, delete: false },
        tickets: { view: true, create: true, edit: false, delete: false },
        reports: { view: true, create: false, edit: false, delete: false },
      }),
    },
  });

  const adminHash = await bcrypt.hash("admin123", 10);
  const staffHash = await bcrypt.hash("staff123", 10);

  const admin = await db.user.upsert({
    where: { email: "admin@logimetrix.in" },
    update: {},
    create: {
      name: "Administrator",
      email: "admin@logimetrix.in",
      passwordHash: adminHash,
      jobTitle: "CRM Director",
      phone: "+91 98200 11223",
      isAdmin: true,
      roleId: adminRole.id,
      language: "en",
    },
  });

  const priya = await db.user.upsert({
    where: { email: "priya@logimetrix.in" },
    update: {},
    create: {
      name: "Priya Sharma",
      email: "priya@logimetrix.in",
      passwordHash: staffHash,
      jobTitle: "Senior Sales Lead",
      phone: "+91 98111 44556",
      isAdmin: false,
      roleId: salesRole.id,
      language: "en",
    },
  });

  const rohan = await db.user.upsert({
    where: { email: "rohan@logimetrix.in" },
    update: {},
    create: {
      name: "Rohan Verma",
      email: "rohan@logimetrix.in",
      passwordHash: staffHash,
      jobTitle: "Project Manager",
      phone: "+91 98333 77889",
      isAdmin: false,
      roleId: salesRole.id,
      language: "en",
    },
  });

  // Settings
  const defaultSettings = [
    { key: "company_name", value: "Logimetrix Technologies", group: "general" },
    { key: "timezone", value: "Asia/Kolkata", group: "general" },
    { key: "date_format", value: "Y-m-d", group: "general" },
    { key: "time_format", value: "24h", group: "general" },
    { key: "pagination_limit", value: "25", group: "general" },
    { key: "allowed_extensions", value: ".png,.jpg,.jpeg,.pdf,.doc,.docx,.xls,.xlsx,.zip,.rar,.txt", group: "general" },
    { key: "max_upload_mb", value: "64", group: "general" },
    { key: "default_currency", value: "INR", group: "finance" },
    { key: "decimal_separator", value: ".", group: "finance" },
    { key: "thousand_separator", value: ",", group: "finance" },
    { key: "invoice_prefix", value: "INV-", group: "finance" },
    { key: "estimate_prefix", value: "EST-", group: "finance" },
    { key: "proposal_prefix", value: "PROP-", group: "finance" },
    { key: "gdpr_enabled", value: "true", group: "gdpr" },
    { key: "gdpr_consent_text", value: "I agree to allow Logimetrix Technologies to store and process my contact details.", group: "gdpr" },
    { key: "ai_provider", value: "compatible", group: "ai" },
    { key: "ai_model", value: "gemini-3.5-flash-lite", group: "ai" },
    { key: "ai_base_url", value: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", group: "ai" },
    { key: "ai_api_key", value: "", group: "ai" },
  ];
  for (const s of defaultSettings) {
    await db.setting.upsert({
      where: { key: s.key },
      update: {},
      create: s,
    });
  }

  // Finance Setup
  await db.currency.upsert({ where: { code: "INR" }, update: {}, create: { code: "INR", symbol: "₹", name: "Indian Rupee", rate: 1, isDefault: true } });
  await db.currency.upsert({ where: { code: "USD" }, update: {}, create: { code: "USD", symbol: "$", name: "US Dollar", rate: 0.012 } });
  await db.currency.upsert({ where: { code: "EUR" }, update: {}, create: { code: "EUR", symbol: "€", name: "Euro", rate: 0.011 } });

  await db.taxRate.upsert({ where: { name: "GST 18%" }, update: {}, create: { name: "GST 18%", rate: 18, isDefault: true } });
  await db.taxRate.upsert({ where: { name: "GST 12%" }, update: {}, create: { name: "GST 12%", rate: 12 } });
  await db.taxRate.upsert({ where: { name: "GST 5%" }, update: {}, create: { name: "GST 5%", rate: 5 } });
  await db.taxRate.upsert({ where: { name: "Zero Tax" }, update: {}, create: { name: "Zero Tax", rate: 0 } });

  for (const name of ["Bank Transfer", "UPI", "Credit Card", "Cheque", "Cash"]) {
    await db.paymentMode.upsert({ where: { name }, update: {}, create: { name } });
  }

  // Customer Groups & Customers
  const gEnt = await db.customerGroup.upsert({ where: { name: "Enterprise" }, update: {}, create: { name: "Enterprise", description: "Large B2B accounts" } });
  const gSmb = await db.customerGroup.upsert({ where: { name: "SMB" }, update: {}, create: { name: "SMB", description: "Small & mid-sized businesses" } });

  const c1 = await db.customer.upsert({
    where: { id: "cust-apex" },
    update: {},
    create: {
      id: "cust-apex",
      company: "Apex Logistics Pvt Ltd",
      phone: "+91 22 4012 8890",
      website: "https://apexlogistics.in",
      vatNumber: "27AABCA1234F1Z5",
      groupId: gEnt.id,
      billingStreet: "402 Business Bay, Lower Parel",
      billingCity: "Mumbai",
      billingState: "Maharashtra",
      billingZip: "400013",
      billingCountry: "India",
      shippingStreet: "402 Business Bay, Lower Parel",
      shippingCity: "Mumbai",
      shippingState: "Maharashtra",
      shippingZip: "400013",
      shippingCountry: "India",
      tags: "logistics,vip",
    },
  });

  const c2 = await db.customer.upsert({
    where: { id: "cust-nova" },
    update: {},
    create: {
      id: "cust-nova",
      company: "Nova Retail Solutions",
      phone: "+91 80 4123 7711",
      website: "https://novaretail.in",
      vatNumber: "29AABCN5678G1Z2",
      groupId: gSmb.id,
      billingStreet: "19 Indiranagar 100ft Rd",
      billingCity: "Bengaluru",
      billingState: "Karnataka",
      billingZip: "560038",
      billingCountry: "India",
      tags: "retail,saas",
    },
  });

  await db.contact.upsert({
    where: { email: "vikram@apexlogistics.in" },
    update: {},
    create: {
      customerId: c1.id,
      firstName: "Vikram",
      lastName: "Mehta",
      email: "vikram@apexlogistics.in",
      phone: "+91 98201 55443",
      title: "VP Operations",
      isPrimary: true,
      gdprConsent: true,
      gdprDate: new Date(),
    },
  });

  await db.contact.upsert({
    where: { email: "ananya@novaretail.in" },
    update: {},
    create: {
      customerId: c2.id,
      firstName: "Ananya",
      lastName: "Iyer",
      email: "ananya@novaretail.in",
      phone: "+91 98450 99881",
      title: "Head of IT",
      isPrimary: true,
      gdprConsent: true,
      gdprDate: new Date(),
    },
  });

  // Lead Statuses & Sources
  const lsNew = await db.leadStatus.upsert({ where: { name: "New" }, update: {}, create: { name: "New", color: "#525252", sortOrder: 1, isDefault: true } });
  const lsContacted = await db.leadStatus.upsert({ where: { name: "Contacted" }, update: {}, create: { name: "Contacted", color: "#2563EB", sortOrder: 2 } });
  const lsQualified = await db.leadStatus.upsert({ where: { name: "Qualified" }, update: {}, create: { name: "Qualified", color: "#7C3AED", sortOrder: 3 } });
  const lsProposal = await db.leadStatus.upsert({ where: { name: "Proposal Sent" }, update: {}, create: { name: "Proposal Sent", color: "#D97706", sortOrder: 4 } });
  const lsWon = await db.leadStatus.upsert({ where: { name: "Customer" }, update: {}, create: { name: "Customer", color: "#16A34A", sortOrder: 5 } });

  const srcWeb = await db.leadSource.upsert({ where: { name: "Website" }, update: {}, create: { name: "Website" } });
  const srcRef = await db.leadSource.upsert({ where: { name: "Referral" }, update: {}, create: { name: "Referral" } });
  const srcLi = await db.leadSource.upsert({ where: { name: "LinkedIn" }, update: {}, create: { name: "LinkedIn" } });

  const leadsData = [
    { name: "Arjun Malhotra", company: "Skyline Infra", email: "arjun@skylineinfra.in", phone: "+91 98100 22334", value: 450000, statusId: lsQualified.id, sourceId: srcWeb.id, assignedToId: priya.id, tags: "enterprise,erp", aiScore: 84 },
    { name: "Sneha Kulkarni", company: "MedCore Diagnostics", email: "sneha@medcore.in", phone: "+91 98220 33445", value: 280000, statusId: lsProposal.id, sourceId: srcRef.id, assignedToId: priya.id, tags: "healthcare", aiScore: 76 },
    { name: "Karan Singhania", company: "Orbit FinTech", email: "karan@orbitfin.in", phone: "+91 98711 55667", value: 620000, statusId: lsContacted.id, sourceId: srcLi.id, assignedToId: admin.id, tags: "fintech,priority", aiScore: 68 },
    { name: "Meera Nair", company: "GreenLeaf Exports", email: "meera@greenleaf.in", phone: "+91 98470 77889", value: 195000, statusId: lsNew.id, sourceId: srcWeb.id, assignedToId: rohan.id, tags: "exports", aiScore: 52 },
    { name: "Vikram Mehta", company: "Apex Logistics Pvt Ltd", email: "vikram.lead@apexlogistics.in", phone: "+91 98201 55443", value: 540000, statusId: lsWon.id, sourceId: srcRef.id, assignedToId: priya.id, convertedCustomerId: c1.id, convertedAt: new Date(), aiScore: 95 },
  ];

  for (const l of leadsData) {
    await db.lead.upsert({
      where: { email: l.email },
      update: {},
      create: l,
    });
  }

  // Items Catalog
  await db.item.upsert({ where: { id: "item-crm-impl" }, update: {}, create: { id: "item-crm-impl", name: "CRM Implementation & Setup", description: "End-to-end deployment, workflow setup, and training", rate: 150000, unit: "project", taxRate: 18, taxName: "GST 18%", groupName: "Services" } });
  await db.item.upsert({ where: { id: "item-support" }, update: {}, create: { id: "item-support", name: "Annual Maintenance & Support", description: "Priority SLA support and upgrades", rate: 60000, unit: "year", taxRate: 18, taxName: "GST 18%", groupName: "Support" } });
  await db.item.upsert({ where: { id: "item-consult" }, update: {}, create: { id: "item-consult", name: "Business Automation Consulting", description: "Process audit and automation", rate: 4500, unit: "hour", taxRate: 18, taxName: "GST 18%", groupName: "Consulting" } });

  // Sales Documents
  const now = new Date();
  const in7Days = new Date(now.getTime() + 7 * 86400000);
  const in4Days = new Date(now.getTime() + 4 * 86400000);
  const ago5Days = new Date(now.getTime() - 5 * 86400000);
  const ago10Days = new Date(now.getTime() - 10 * 86400000);

  await db.proposal.upsert({
    where: { number: "PROP-2026-001" },
    update: {},
    create: {
      number: "PROP-2026-001",
      subject: "Fleet CRM & Billing Suite",
      customerId: c1.id,
      toName: "Vikram Mehta",
      toEmail: "vikram@apexlogistics.in",
      status: "Sent",
      subtotal: 320000,
      taxTotal: 57600,
      total: 377600,
      validUntil: in7Days,
      content: "Comprehensive CRM rollout covering leads, billing, tickets, and analytics.",
      itemsJson: JSON.stringify([{ name: "CRM Implementation & Setup", qty: 1, rate: 150000, taxRate: 18 }]),
    },
  });

  await db.estimate.upsert({
    where: { number: "EST-2026-001" },
    update: {},
    create: {
      number: "EST-2026-001",
      customerId: c2.id,
      status: "Accepted",
      issueDate: ago10Days,
      expiryDate: in7Days,
      subtotal: 180000,
      taxTotal: 32400,
      total: 212400,
      itemsJson: JSON.stringify([{ name: "CRM Implementation & Setup", qty: 1, rate: 150000, taxRate: 18 }]),
    },
  });

  const inv1 = await db.invoice.upsert({
    where: { number: "INV-2026-001" },
    update: {},
    create: {
      number: "INV-2026-001",
      customerId: c1.id,
      status: "Paid",
      issueDate: ago10Days,
      dueDate: ago5Days,
      subtotal: 150000,
      taxTotal: 27000,
      total: 177000,
      amountPaid: 177000,
      itemsJson: JSON.stringify([{ name: "CRM Implementation & Setup", qty: 1, rate: 150000, taxRate: 18 }]),
    },
  });

  await db.invoice.upsert({
    where: { number: "INV-2026-002" },
    update: {},
    create: {
      number: "INV-2026-002",
      customerId: c2.id,
      status: "Partially Paid",
      issueDate: ago5Days,
      dueDate: in7Days,
      subtotal: 100000,
      taxTotal: 18000,
      total: 118000,
      amountPaid: 50000,
      itemsJson: JSON.stringify([{ name: "Annual Maintenance & Support", qty: 1, rate: 60000, taxRate: 18 }]),
    },
  });

  await db.invoice.upsert({
    where: { number: "INV-2026-003" },
    update: {},
    create: {
      number: "INV-2026-003",
      customerId: c1.id,
      status: "Overdue",
      issueDate: ago10Days,
      dueDate: ago5Days,
      subtotal: 60000,
      taxTotal: 10800,
      total: 70800,
      amountPaid: 0,
      itemsJson: JSON.stringify([{ name: "Annual Maintenance & Support", qty: 1, rate: 60000, taxRate: 18 }]),
    },
  });

  const existingPay = await db.payment.findFirst({ where: { invoiceId: inv1.id } });
  if (!existingPay) {
    await db.payment.create({
      data: { invoiceId: inv1.id, amount: 177000, paymentMode: "Bank Transfer", reference: "NEFT-884422", paidAt: ago5Days },
    });
  }

  // Expenses
  const expCatCloud = await db.expenseCategory.upsert({ where: { name: "Cloud & Hosting" }, update: {}, create: { name: "Cloud & Hosting" } });
  const expCatTravel = await db.expenseCategory.upsert({ where: { name: "Travel" }, update: {}, create: { name: "Travel" } });
  const expCatSw = await db.expenseCategory.upsert({ where: { name: "Software Licenses" }, update: {}, create: { name: "Software Licenses" } });

  await db.expense.upsert({
    where: { id: "exp-1" },
    update: {},
    create: { id: "exp-1", name: "AWS Production Server", amount: 18500, taxRate: 18, expenseDate: ago5Days, categoryId: expCatCloud.id, userId: admin.id, paymentMode: "Credit Card" },
  });
  await db.expense.upsert({
    where: { id: "exp-2" },
    update: {},
    create: { id: "exp-2", name: "Mumbai Client Kickoff Travel", amount: 12400, taxRate: 0, expenseDate: ago10Days, categoryId: expCatTravel.id, customerId: c1.id, userId: priya.id, billable: true },
  });
  await db.expense.upsert({
    where: { id: "exp-3" },
    update: {},
    create: { id: "exp-3", name: "Workspace Email Suite", amount: 6500, taxRate: 18, expenseDate: now, categoryId: expCatSw.id, userId: admin.id },
  });

  // Subscriptions & Contracts
  await db.subscription.upsert({
    where: { id: "sub-1" },
    update: {},
    create: { id: "sub-1", name: "Apex Support Retainer", customerId: c1.id, planName: "Enterprise SLA", amount: 25000, interval: "monthly", status: "Active", nextBilling: in7Days },
  });

  const ctSla = await db.contractType.upsert({ where: { name: "Annual SLA" }, update: {}, create: { name: "Annual SLA" } });
  await db.contract.upsert({
    where: { id: "cont-1" },
    update: {},
    create: { id: "cont-1", subject: "Apex Logistics Annual SLA", customerId: c1.id, typeId: ctSla.id, value: 300000, startDate: ago10Days, endDate: in4Days, status: "Signed" },
  });

  // Projects & Tasks
  const p1 = await db.project.upsert({
    where: { id: "proj-apex" },
    update: {},
    create: {
      id: "proj-apex",
      name: "Apex CRM Rollout",
      description: "Full deployment of sales, billing, and helpdesk modules",
      customerId: c1.id,
      status: "In Progress",
      budget: 350000,
      progress: 62,
      startDate: ago10Days,
      deadline: in7Days,
      tags: "crm,enterprise",
    },
  });

  const p2 = await db.project.upsert({
    where: { id: "proj-nova" },
    update: {},
    create: {
      id: "proj-nova",
      name: "Nova Analytics Portal",
      description: "Custom revenue and support reporting dashboard",
      customerId: c2.id,
      status: "Not Started",
      budget: 180000,
      progress: 0,
      startDate: now,
      deadline: new Date(now.getTime() + 30 * 86400000),
    },
  });

  await db.projectMember.upsert({ where: { projectId_userId: { projectId: p1.id, userId: admin.id } }, update: {}, create: { projectId: p1.id, userId: admin.id, role: "Lead" } });
  await db.projectMember.upsert({ where: { projectId_userId: { projectId: p1.id, userId: rohan.id } }, update: {}, create: { projectId: p1.id, userId: rohan.id, role: "Manager" } });

  const ms1 = await db.milestone.upsert({
    where: { id: "ms-1" },
    update: {},
    create: { id: "ms-1", projectId: p1.id, name: "Data Migration", dueDate: in4Days, sortOrder: 1 },
  });

  await db.task.upsert({
    where: { id: "task-1" },
    update: {},
    create: {
      id: "task-1",
      title: "Migrate customer master records",
      description: "Clean CSV export and verify billing/shipping addresses",
      status: "In Progress",
      priority: "High",
      billable: true,
      hourlyRate: 2500,
      projectId: p1.id,
      milestoneId: ms1.id,
      assignedToId: admin.id,
      dueDate: in4Days,
      tags: "migration,data",
    },
  });

  await db.task.upsert({
    where: { id: "task-2" },
    update: {},
    create: {
      id: "task-2",
      title: "Follow up on Skyline Infra proposal",
      description: "Share revised GST quote and schedule demo call",
      status: "Not Started",
      priority: "Urgent",
      assignedToId: priya.id,
      dueDate: in4Days,
      tags: "sales,followup",
    },
  });

  await db.task.upsert({
    where: { id: "task-3" },
    update: {},
    create: {
      id: "task-3",
      title: "Configure role permissions matrix",
      status: "Complete",
      priority: "Medium",
      projectId: p1.id,
      assignedToId: rohan.id,
      dueDate: ago5Days,
    },
  });

  await db.checklistTemplate.upsert({
    where: { name: "New Client Onboarding" },
    update: {},
    create: {
      name: "New Client Onboarding",
      itemsJson: JSON.stringify(["Verify GST & billing info", "Create customer portal access", "Schedule kickoff call", "Assign support contact"]),
    },
  });

  // Tickets & Helpdesk
  const depSup = await db.ticketDepartment.upsert({ where: { name: "Technical Support" }, update: {}, create: { name: "Technical Support", email: "support@logimetrix.in" } });
  const depBill = await db.ticketDepartment.upsert({ where: { name: "Billing" }, update: {}, create: { name: "Billing", email: "billing@logimetrix.in" } });

  const tsOpen = await db.ticketStatus.upsert({ where: { name: "Open" }, update: {}, create: { name: "Open", color: "#2563EB" } });
  await db.ticketStatus.upsert({ where: { name: "In Progress" }, update: {}, create: { name: "In Progress", color: "#D97706" } });
  await db.ticketStatus.upsert({ where: { name: "Answered" }, update: {}, create: { name: "Answered", color: "#7C3AED" } });
  await db.ticketStatus.upsert({ where: { name: "Closed" }, update: {}, create: { name: "Closed", color: "#16A34A" } });

  const tpHigh = await db.ticketPriority.upsert({ where: { name: "High" }, update: {}, create: { name: "High", color: "#DC2626" } });
  await db.ticketPriority.upsert({ where: { name: "Medium" }, update: {}, create: { name: "Medium", color: "#D97706" } });
  await db.ticketPriority.upsert({ where: { name: "Low" }, update: {}, create: { name: "Low", color: "#525252" } });

  await db.ticketService.upsert({ where: { name: "CRM Setup" }, update: {}, create: { name: "CRM Setup" } });
  await db.predefinedReply.upsert({
    where: { title: "Received — Under Review" },
    update: {},
    create: { title: "Received — Under Review", body: "Thank you for contacting Logimetrix Support. Our team is reviewing your request and will update you shortly." },
  });

  await db.ticket.upsert({
    where: { number: "TKT-1001" },
    update: {},
    create: {
      number: "TKT-1001",
      subject: "Unable to export monthly invoice CSV",
      message: "Hi team, when filtering invoices by last month, we need the CSV download button enabled for billing staff.",
      customerId: c1.id,
      requester: "Vikram Mehta",
      requesterEmail: "vikram@apexlogistics.in",
      departmentId: depSup.id,
      statusId: tsOpen.id,
      priorityId: tpHigh.id,
      assignedToId: admin.id,
    },
  });

  await db.ticket.upsert({
    where: { number: "TKT-1002" },
    update: {},
    create: {
      number: "TKT-1002",
      subject: "Clarification on GST breakup in INV-2026-002",
      message: "Please share updated tax breakup PDF for our accounts team.",
      customerId: c2.id,
      requester: "Ananya Iyer",
      requesterEmail: "ananya@novaretail.in",
      departmentId: depBill.id,
      statusId: tsOpen.id,
      priorityId: tpHigh.id,
      assignedToId: priya.id,
    },
  });

  // KB Articles
  await db.kBArticle.upsert({
    where: { slug: "getting-started-with-crm" },
    update: {},
    create: {
      title: "Getting Started with Logimetrix CRM",
      slug: "getting-started-with-crm",
      category: "Onboarding",
      content: "Use the left sidebar to navigate Leads, Customers, Sales & Billing, Projects, Tasks, and Support. Press Ctrl+K for global search or Ctrl+I to open the Flow AI Assistant.",
      views: 128,
      helpful: 24,
    },
  });

  // Announcements, Newsfeed, Todos, Notifications, Cron Log
  const existingAnn = await db.announcement.findFirst();
  if (!existingAnn) {
    await db.announcement.create({
      data: { name: "Welcome to Logimetrix CRM v1.0", message: "All 16 core modules and Flow AI Assistant are now live in one unified dashboard." },
    });
  }

  const existingTodo = await db.todoItem.findFirst({ where: { userId: admin.id } });
  if (!existingTodo) {
    await db.todoItem.createMany({
      data: [
        { userId: admin.id, description: "Review overdue invoice INV-2026-003", sortOrder: 1 },
        { userId: admin.id, description: "Approve Apex Logistics annual SLA renewal", sortOrder: 2 },
        { userId: admin.id, description: "Check weekly team workload", finished: true, finishedAt: now, sortOrder: 3 },
      ],
    });
  }

  const existingNotif = await db.notification.findFirst({ where: { userId: admin.id } });
  if (!existingNotif) {
    await db.notification.createMany({
      data: [
        { userId: admin.id, title: "Contract expiring soon", message: "Apex Logistics Annual SLA expires in 4 days.", link: "/contracts" },
        { userId: admin.id, title: "Overdue invoice", message: "INV-2026-003 (₹70,800) is past due.", link: "/sales?tab=invoices" },
      ],
    });
  }

  const existingPost = await db.newsfeedPost.findFirst();
  if (!existingPost) {
    await db.newsfeedPost.create({
      data: {
        authorId: admin.id,
        content: "Welcome team! Our new unified Logimetrix CRM is live. Use Flow (Ctrl+I) for quick AI insights and briefings.",
        pinned: true,
      },
    });
  }

  const existingCron = await db.cronJobLog.findFirst();
  if (!existingCron) {
    await db.cronJobLog.create({
      data: { jobName: "daily_reminders_and_stats", status: "success", message: "All scheduled checks healthy" },
    });
  }

  console.log("Seed complete! Admin login: admin@logimetrix.in / admin123");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
