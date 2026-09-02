const state={user:null,route:"dashboard",routeParam:null};
const appEl=document.getElementById("app");
const API_BASE=window.location.port==="5000"?"":"http://127.0.0.1:5000";
const isAdmin=()=>state.user?.role==="admin";
const isStaff=()=>state.user?.role==="staff";
let liveDateTimer=null;
let adminAttendanceModalState={employeeId:null,employeeName:"",month:null,year:null};

function formatCurrency(v){return new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:2}).format(Number(v||0));}
async function api(path,options={}){const r=await fetch(`${API_BASE}/api${path}`,{...options,credentials:"include",headers:{"Content-Type":"application/json",...(options.headers||{})}});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||"Request failed");return d;}
function setRoute(){const h=window.location.hash.replace(/^#\/?/,"");if(!h){state.route="dashboard";state.routeParam=null;return;}const p=h.split("/");state.route=p[0]||"dashboard";state.routeParam=p[1]||null;}
function navLink(route,label){const a=state.route===route?"active":"";return `<a class="side-link ${a}" href="#/${route}">${label}</a>`;}
function todayIsoDate(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;}

function layout(content){
  const links=isAdmin()?[
    navLink("dashboard","Dashboard"),navLink("employees","Employees"),navLink("attendance","Attendance"),navLink("payroll","Payroll"),navLink("leaves","Leave Requests"),navLink("reports","Reports")
  ]:[navLink("dashboard","Dashboard"),navLink("attendance","My Attendance"),navLink("payroll","My Payslips"),navLink("leaves","Leave Application")];
  return `<div class="layout"><aside class="sidebar"><div class="brand"><div class="brand-badge">NX</div><div><h3 style="color:#fff">Nexus Engine</h3><div class="muted" style="color:#94a3b8">${state.user?.name||""}</div><div class="muted" style="color:#7dd3fc">${isAdmin()?"Admin":"Staff"}</div></div></div>${links.join("")}<button id="logout-btn" class="btn btn-outline space-top" style="width:100%">Logout</button></aside><main class="main">${content}</main></div>`;
}

function authView(){
  appEl.innerHTML=`<div class="auth-wrap"><section class="card auth-card">
    <div class="brand auth-brand"><div class="brand-badge">NX</div><div><h2>Nexus Engine</h2><div class="muted">Payroll &amp; attendance portal</div></div></div>

    <div class="auth-tabs"><button id="tab-login" class="auth-tab active" type="button">Sign in</button><button id="tab-register" class="auth-tab" type="button">Register</button></div>

    <form id="login-form" class="auth-form space-top">
      <div><label>Role</label><select id="login-role"><option value="staff">Staff</option><option value="admin">Admin</option></select></div>
      <div><label>Username</label><input id="username" autocomplete="username" required /></div>
      <div><label>Password</label><input id="password" type="password" autocomplete="current-password" required /></div>
      <button class="btn btn-primary btn-block" type="submit">Sign in</button>
      <div id="login-msg" class="msg error"></div>
    </form>

    <form id="register-form" class="auth-form space-top hidden">
      <div class="row row-2"><div><label>Name</label><input name="name" required /></div><div><label>Email</label><input name="email" type="email" required /></div></div>
      <div class="row row-2"><div><label>Username</label><input name="username" required /></div><div><label>Password</label><input name="password" type="password" required /></div></div>
      <div class="row row-2"><div><label>Department</label><input name="department" required /></div><div><label>Position</label><input name="position" required /></div></div>
      <div class="row row-2"><div><label>Join Date</label><input name="joinDate" type="date" required /></div><div><label>Employee Code (optional)</label><input name="employeeCode" /></div></div>
      <button class="btn btn-primary btn-block" type="submit">Create staff account</button>
      <div id="register-msg" class="msg"></div>
      <div class="muted auth-hint">New staff accounts need admin approval before first sign in.</div>
    </form>
  </section></div>`;
}
function toggleModal(id,show){const e=document.getElementById(id);if(e)e.classList.toggle("hidden",!show);}

async function dashboardView(){
  if(isStaff()) return staffDashboardView();
  const [summary,recent]=await Promise.all([api("/dashboard/summary"),api("/dashboard/recent-payroll")]);
  const paidRuns=recent.filter(r=>r.status==="paid").length;
  const avgNet=recent.length?recent.reduce((sum,r)=>sum+Number(r.netSalary||0),0)/recent.length:0;
  const activeRate=summary.totalEmployees?Math.round((summary.activeEmployees/summary.totalEmployees)*100):0;
  return layout(`<div class="header dashboard-head"><div><h2>Nexus Control Deck</h2><div class="muted">Realtime view of workforce, payroll health, and processing momentum</div></div><div class="dashboard-chips"><span class="day-chip">${new Date().toLocaleDateString("en-IN",{weekday:"long",day:"2-digit",month:"short",year:"numeric"})}</span><span class="status-chip ${summary.pendingPayroll?"status-chip-danger":"status-chip-ok"}">${summary.pendingPayroll?`${summary.pendingPayroll} pending run(s)`:"All payroll clear"}</span></div></div>
  <section class="card dashboard-hero command-hero"><div><div class="hero-title">Nexus Engine Admin Dashboard</div><div class="hero-subtitle">Operational confidence for every payroll cycle</div></div><div class="hero-kpis"><div><span>Active Workforce</span><strong>${activeRate}%</strong></div><div><span>Paid in Recent Runs</span><strong>${paidRuns}</strong></div><div><span>Current Month Payroll</span><strong>${formatCurrency(summary.totalPayrollThisMonth)}</strong></div><div><span>Avg Net (Recent)</span><strong>${formatCurrency(avgNet)}</strong></div></div></section>
  <div class="dashboard-kpis space-top"><div class="card stat kpi-card kpi-team"><div class="muted">Total Employees</div><div class="value">${summary.totalEmployees}</div></div><div class="card stat kpi-card kpi-active"><div class="muted">Active Employees</div><div class="value">${summary.activeEmployees}</div></div><div class="card stat kpi-card kpi-payroll"><div class="muted">Payroll This Month</div><div class="value">${formatCurrency(summary.totalPayrollThisMonth)}</div></div><div class="card stat kpi-card kpi-pending"><div class="muted">Pending Payroll</div><div class="value">${summary.pendingPayroll}</div></div></div>
  <div class="grid-2 dashboard-panels space-top"><div class="card section"><h3>Processing Pulse</h3><div class="ops-list space-top"><div><div class="ops-row"><span class="ops-label">Active Employee Ratio</span><span class="ops-value">${activeRate}%</span></div><div class="ops-bar"><span style="width:${Math.max(activeRate,6)}%"></span></div></div><div><div class="ops-row"><span class="ops-label">Paid Runs (Recent)</span><span class="ops-value">${paidRuns}/${recent.length||1}</span></div><div class="ops-bar"><span style="width:${recent.length?Math.max(Math.round((paidRuns/recent.length)*100),8):8}%"></span></div></div><div class="ops-row"><span class="ops-label">Payroll Liability</span><span class="ops-value">${formatCurrency(summary.totalPayrollThisMonth)}</span></div><div class="ops-row"><span class="ops-label">Pending Approvals</span><span class="ops-value">${summary.pendingPayroll}</span></div></div></div>
  <div class="card section"><h3>Recent Payroll Activity</h3><table class="space-top activity-table"><thead><tr><th>Employee</th><th>Month</th><th>Net Salary</th><th>Status</th></tr></thead><tbody>${recent.map(r=>`<tr><td>${r.employeeName}</td><td>${r.month}/${r.year}</td><td>${formatCurrency(r.netSalary)}</td><td><span class="badge ${r.status==="paid"?"badge-ok":"badge-warn"}">${r.status}</span></td></tr>`).join("")}</tbody></table></div></div>`);
}

async function staffDashboardView(){
  const d=new Date(),m=d.getMonth()+1,y=d.getFullYear();
  const [att,pay,leaves]=await Promise.all([api(`/attendance?month=${m}&year=${y}`),api(`/payroll`),api(`/leaves`)]);
  const pending=leaves.filter(x=>x.status==="pending").length;
  return layout(`<div class="header"><div><h2>Staff Dashboard</h2><div class="muted">Your attendance, payslips, and leave activity</div></div></div><div class="grid-4"><div class="card stat"><div class="muted">Attendance (${m}/${y})</div><div class="value">${att.length}</div></div><div class="card stat"><div class="muted">Payslips</div><div class="value">${pay.length}</div></div><div class="card stat"><div class="muted">Pending Leaves</div><div class="value">${pending}</div></div><div class="card stat"><div class="muted">Approved Leaves</div><div class="value">${leaves.filter(x=>x.status==="approved").length}</div></div></div>`);
}

async function employeesView(){const employees=await api("/employees");const pending=await api("/staff-registration-requests").catch(()=>[]);return layout(`<div class="header"><div><h2>Employees</h2><div class="muted">Employee record management</div></div><button id="open-pending-requests" class="btn btn-primary">Pending Requests (${pending.length})</button></div><div class="card section"><table><thead><tr><th>Code</th><th>Name</th><th>Department</th><th>Base Salary</th><th>Status</th><th>Actions</th></tr></thead><tbody>${employees.map(e=>`<tr><td>${e.employeeCode}</td><td>${e.name}<div class="muted">${e.email}</div></td><td>${e.department}</td><td>${formatCurrency(e.baseSalary)}</td><td><span class="badge ${e.status==="active"?"badge-ok":"badge-danger"}">${e.status}</span></td><td class="actions"><a href="#/employees/${e.id}" class="btn btn-outline" style="text-decoration:none">Edit</a><button class="btn btn-outline del-emp" data-id="${e.id}">Delete</button></td></tr>`).join("")}</tbody></table></div><div id="pending-requests-modal" class="modal hidden"><div class="modal-box card attendance-modal-box"><div class="header"><div><h3>Staff Registration Requests</h3><div class="muted">Approve or deny staff signup requests</div></div><button id="close-pending-requests" class="btn btn-outline" type="button">Close</button></div><div id="pending-requests-content" class="space-top">${pending.length?`<table><thead><tr><th>Name</th><th>Username</th><th>Email</th><th>Department</th><th>Position</th><th>Join Date</th><th>Action</th></tr></thead><tbody>${pending.map(r=>`<tr><td>${r.name}</td><td>${r.username}</td><td>${r.email}</td><td>${r.department||"-"}</td><td>${r.position||"-"}</td><td>${r.joinDate||"-"}</td><td class="actions"><button class="btn btn-outline decide-req" data-id="${r.id}" data-decision="approved">Approve</button><button class="btn btn-outline decide-req" data-id="${r.id}" data-decision="denied">Deny</button></td></tr>`).join("")}</tbody></table>`:`<div class="muted">No pending requests.</div>`}</div><div id="pending-requests-msg" class="msg"></div></div></div>`);}

async function employeeFormView(){const edit=state.routeParam&&state.routeParam!=="new";const e=edit?await api(`/employees/${state.routeParam}`):null;return layout(`<div class="header"><div><h2>${edit?"Edit":"Add"} Employee</h2></div><a href="#/employees" class="btn btn-outline" style="text-decoration:none">Back</a></div><form id="emp-form" class="card section row"><div class="row row-2"><div><label>Employee Code</label><input name="employeeCode" value="${e?.employeeCode||""}" required /></div><div><label>Name</label><input name="name" value="${e?.name||""}" required /></div></div><div class="row row-2"><div><label>Email</label><input name="email" value="${e?.email||""}" required /></div><div><label>Department</label><input name="department" value="${e?.department||""}" required /></div></div><div class="row row-2"><div><label>Position</label><input name="position" value="${e?.position||""}" required /></div><div><label>Join Date</label><input name="joinDate" type="date" value="${e?.joinDate||""}" required /></div></div><div class="row row-2"><div><label>Base Salary</label><input name="baseSalary" type="number" value="${e?.baseSalary||0}" required /></div><div><label>Allowance</label><input name="allowance" type="number" value="${e?.allowance||0}" /></div></div><div class="actions"><button class="btn btn-primary" type="submit">Save</button></div><div id="emp-msg" class="msg"></div></form>`);}
async function attendanceView(){
  const d=new Date();const today=todayIsoDate();const m=d.getMonth()+1,y=d.getFullYear();
  let employees=[];let att=[];
  if(isAdmin()){employees=await api("/employees");}else{att=await api(`/attendance?month=${m}&year=${y}`);}
  return layout(`<div class="header"><div><h2>${isAdmin()?"Attendance":"My Attendance"}</h2><div class="muted">${isAdmin()?"Employee-wise attendance review and approvals":"View your attendance"}</div></div></div>
  ${isAdmin()?`<div class="card section"><div class="toolbar"><strong>Employee Attendance List</strong></div><table><thead><tr><th>Code</th><th>Name</th><th>Department</th><th>Status</th><th>Action</th></tr></thead><tbody>${employees.map(e=>`<tr><td>${e.employeeCode}</td><td>${e.name}</td><td>${e.department}</td><td><span class="badge badge-warn">review</span></td><td><button class="btn btn-primary view-attendance" data-id="${e.id}" data-name="${e.name}">View</button></td></tr>`).join("")}</tbody></table></div>
  <div id="admin-attendance-modal" class="modal hidden"><div class="modal-box card attendance-modal-box"><div class="header"><div><h3 id="admin-att-title">Employee Attendance</h3><div class="muted" id="admin-att-subtitle"></div></div><button id="close-admin-attendance-modal" class="btn btn-outline" type="button">Close</button></div><div class="row row-2"><div><label>Month</label><input id="admin-att-month" type="number" min="1" max="12" value="${m}" /></div><div><label>Year</label><input id="admin-att-year" type="number" min="2000" max="2100" value="${y}" /></div></div><div class="actions space-top"><button id="admin-att-load" class="btn btn-primary" type="button">Load</button><button id="admin-att-export" class="btn btn-outline" type="button">Export CSV</button></div><div id="admin-att-msg" class="msg"></div><div id="admin-att-content" class="space-top"></div></div></div>`:`<form id="att-form" class="card section row"><div class="row row-2"><div><label>Date</label><input id="staff-live-date" type="date" name="date" value="${today}" readonly /></div><div><label>Status</label><input value="present" readonly /></div></div><div class="row row-2"><div><label>Check In</label><input id="staff-check-in-view" value="${(att.find(x=>x.date===today)||{}).checkIn||"-"}" readonly /></div><div><label>Check Out</label><input id="staff-check-out-view" value="${(att.find(x=>x.date===today)||{}).checkOut||"-"}" readonly /></div></div><div class="actions"><button id="staff-mark-in" class="btn btn-primary" type="button">Mark In</button><button id="staff-mark-out" class="btn btn-outline" type="button">Mark Out</button></div><div id="att-msg" class="msg"></div></form>
  <div class="card section"><h3>This Month Records (${m}/${y})</h3><table class="space-top"><thead><tr><th>Date</th><th>Status</th><th>Hours</th><th>Overtime</th><th>Notes</th></tr></thead><tbody>${att.map(a=>`<tr><td>${a.date}</td><td>${a.status}${a.isPaidLeave?" (paid)":""}</td><td>${a.hoursWorked||"-"}</td><td>${a.overtimeHours||0}</td><td>${a.notes||"-"}</td></tr>`).join("")}</tbody></table></div>`}`);
}

async function staffMembersView(){const staff=await api("/staff");return layout(`<div class="header"><div><h2>Staff Members</h2><div class="muted">Manage staff user list and remove members</div></div></div><div class="card section"><table><thead><tr><th>Name</th><th>Username</th><th>Employee Code</th><th>Department</th><th>Position</th><th>Action</th></tr></thead><tbody>${staff.map(s=>`<tr><td>${s.name}</td><td>${s.username}</td><td>${s.employeeCode||"-"}</td><td>${s.department||"-"}</td><td>${s.position||"-"}</td><td><button class="btn btn-outline del-staff" data-id="${s.userId}" data-name="${s.name}">Delete</button></td></tr>`).join("")}</tbody></table></div>`);}

async function loadAdminAttendanceCalendar(){
  if(!adminAttendanceModalState.employeeId)return;
  const monthInput=document.getElementById("admin-att-month");
  const yearInput=document.getElementById("admin-att-year");
  const month=Number(monthInput?.value||0);
  const year=Number(yearInput?.value||0);
  const msg=document.getElementById("admin-att-msg");
  const content=document.getElementById("admin-att-content");
  msg.className="msg";msg.textContent="";
  try{
    const data=await api(`/attendance/calendar?employeeId=${adminAttendanceModalState.employeeId}&month=${month}&year=${year}`);
    adminAttendanceModalState.month=month;
    adminAttendanceModalState.year=year;
    document.getElementById("admin-att-subtitle").textContent=`${data.employeeName} (${data.employeeCode}) - ${month}/${year}`;
    content.innerHTML=`<table><thead><tr><th>Date</th><th>Status</th><th>Check In</th><th>Check Out</th><th>Action</th></tr></thead><tbody>${data.days.map(day=>`<tr><td>${day.date}</td><td><span class="badge ${day.status==="pending"?"badge-danger":day.status==="paid_leave"?"badge-ok":"badge-warn"}">${day.status}</span></td><td>${day.checkIn||"-"}</td><td>${day.checkOut||"-"}</td><td>${day.status==="pending"?`<select class="pending-action" data-date="${day.date}"><option value="">Select</option><option value="absent">Absent</option><option value="paid_leave">Paid Leave</option><option value="leave">Leave</option></select><button class="btn btn-outline apply-pending" data-date="${day.date}">Apply</button>`:"-"}</td></tr>`).join("")}</tbody></table>`;
    wireAdminAttendanceActions();
  }catch(err){
    try{
      const rows=await api(`/attendance?employeeId=${adminAttendanceModalState.employeeId}&month=${month}&year=${year}`);
      const daysInMonth=new Date(year,month,0).getDate();
      const byDate={};rows.forEach(r=>{byDate[r.date]=r;});
      const days=[];
      for(let day=1;day<=daysInMonth;day++){
        const dateStr=`${year}-${String(month).padStart(2,"0")}-${String(day).padStart(2,"0")}`;
        const row=byDate[dateStr];
        if(!row)days.push({date:dateStr,status:"pending",checkIn:null,checkOut:null});
        else days.push({date:dateStr,status:row.status==="leave"&&row.isPaidLeave?"paid_leave":row.status,checkIn:row.checkIn,checkOut:row.checkOut});
      }
      document.getElementById("admin-att-subtitle").textContent=`${adminAttendanceModalState.employeeName} - ${month}/${year}`;
      content.innerHTML=`<table><thead><tr><th>Date</th><th>Status</th><th>Check In</th><th>Check Out</th><th>Action</th></tr></thead><tbody>${days.map(day=>`<tr><td>${day.date}</td><td><span class="badge ${day.status==="pending"?"badge-danger":day.status==="paid_leave"?"badge-ok":"badge-warn"}">${day.status}</span></td><td>${day.checkIn||"-"}</td><td>${day.checkOut||"-"}</td><td>${day.status==="pending"?`<select class="pending-action" data-date="${day.date}"><option value="">Select</option><option value="absent">Absent</option><option value="paid_leave">Paid Leave</option><option value="leave">Leave</option></select><button class="btn btn-outline apply-pending" data-date="${day.date}">Apply</button>`:"-"}</td></tr>`).join("")}</tbody></table>`;
      wireAdminAttendanceActions();
      msg.className="msg ok";msg.textContent="Loaded in compatibility mode. Restart backend to enable full attendance APIs.";
    }catch(innerErr){
      msg.className="msg error";msg.textContent=innerErr.message||err.message;
    }
  }
}

function wireAdminAttendanceActions(){
  document.querySelectorAll(".apply-pending").forEach(btn=>{btn.addEventListener("click",async()=>{const date=btn.dataset.date;const sel=document.querySelector(`.pending-action[data-date="${date}"]`);const status=sel?.value||"";const msg=document.getElementById("admin-att-msg");if(!status){msg.className="msg error";msg.textContent="Select a status first.";return;}try{await api("/attendance/calendar/mark",{method:"PUT",body:JSON.stringify({employeeId:adminAttendanceModalState.employeeId,date,status})});msg.className="msg ok";msg.textContent=`Updated ${date} as ${status}.`;await loadAdminAttendanceCalendar();}catch(err){msg.className="msg error";msg.textContent=err.message;}});});
}

async function payrollView(){const d=new Date(),m=d.getMonth()+1,y=d.getFullYear();const payroll=await api(isAdmin()?`/payroll?month=${m}&year=${y}`:"/payroll");return layout(`<div class="header"><div><h2>${isAdmin()?"Payroll":"My Payroll Slips"}</h2><div class="muted">Salary details and payslips</div></div>${isAdmin()?`<button id="run-payroll" class="btn btn-primary">Run ${m}/${y} Payroll</button>`:""}</div><div class="card section"><table><thead><tr><th>Employee</th><th>Days Worked</th><th>Gross</th><th>Deductions</th><th>Net</th><th>Status</th><th>Payslip</th></tr></thead><tbody>${payroll.map(p=>`<tr><td>${p.employeeName}<div class="muted">${p.department}</div></td><td>${p.daysWorked}/${p.totalDays}</td><td>${formatCurrency(p.grossSalary)}</td><td>${formatCurrency(p.deductions)}</td><td>${formatCurrency(p.netSalary)}</td><td><span class="badge ${p.status==="paid"?"badge-ok":"badge-warn"}">${p.status}</span></td><td><a href="#/payroll/${p.id}" class="btn btn-outline" style="text-decoration:none">View</a></td></tr>`).join("")}</tbody></table><div id="payroll-msg" class="msg"></div></div>`);}

async function payrollDetailView(){const id=state.routeParam;const p=await api(`/payroll/${id}`);return layout(`<div class="header"><div><h2>Payslip</h2><div class="muted">${p.employeeName} - ${p.month}/${p.year}</div></div><div class="actions"><a href="#/payroll" class="btn btn-outline" style="text-decoration:none">Back</a>${isStaff()?`<button id="download-payslip-pdf" class="btn btn-primary" type="button">Download PDF</button>`:""}</div></div><div class="card section"><table><tbody><tr><td>Base Salary</td><td>${formatCurrency(p.baseSalary)}</td></tr><tr><td>Allowance</td><td>${formatCurrency(p.allowance)}</td></tr><tr><td>Bonus</td><td>${formatCurrency(p.bonus)}</td></tr><tr><td>Overtime Pay</td><td>${formatCurrency(p.overtimePay)}</td></tr><tr><td>Leave Deduction</td><td>${formatCurrency(p.leaveDeduction)}</td></tr><tr><td>Tax Deduction</td><td>${formatCurrency(p.taxDeduction)}</td></tr><tr><td>PF Deduction</td><td>${formatCurrency(p.pfDeduction)}</td></tr><tr><td>Health Deduction</td><td>${formatCurrency(p.healthDeduction)}</td></tr><tr><td><strong>Net Salary</strong></td><td><strong>${formatCurrency(p.netSalary)}</strong></td></tr></tbody></table>${isAdmin()?`<form id="bonus-form" class="row row-2 space-top"><div><label>Bonus</label><input name="bonus" type="number" value="${p.bonus||0}" /></div><div><label>Bonus Type</label><input name="bonusType" value="${p.bonusType||""}" /></div><button class="btn btn-primary" type="submit">Update Bonus</button><button id="mark-paid" class="btn btn-outline" type="button">Mark as Paid</button></form>`:""}<div id="detail-msg" class="msg"></div></div>`);}

async function leavesView(){const leaves=await api("/leaves");if(isAdmin()){return layout(`<div class="header"><div><h2>Leave Requests</h2><div class="muted">Approve or deny staff requests</div></div></div><div class="card section"><table><thead><tr><th>Employee</th><th>From</th><th>To</th><th>Reason</th><th>Status</th><th>Action</th></tr></thead><tbody>${leaves.map(l=>`<tr><td>${l.employeeName}</td><td>${l.fromDate}</td><td>${l.toDate}</td><td>${l.reason}</td><td><span class="badge ${l.status==="approved"?"badge-ok":l.status==="denied"?"badge-danger":"badge-warn"}">${l.status}</span></td><td class="actions">${l.status==="pending"?`<button class="btn btn-outline leave-action" data-id="${l.id}" data-status="approved">Approve</button><button class="btn btn-outline leave-action" data-id="${l.id}" data-status="denied">Deny</button>`:"-"}</td></tr>`).join("")}</tbody></table><div id="leave-msg" class="msg"></div></div>`);}return layout(`<div class="header"><div><h2>Leave Application</h2><div class="muted">Submit leave for admin approval</div></div></div><form id="leave-form" class="card section row"><div class="row row-2"><div><label>From Date</label><input name="fromDate" type="date" required /></div><div><label>To Date</label><input name="toDate" type="date" required /></div></div><div><label>Reason</label><textarea name="reason" required></textarea></div><div class="actions"><button class="btn btn-primary" type="submit">Apply Leave</button></div><div id="leave-msg" class="msg"></div></form><div class="card section space-top"><h3>My Leave Requests</h3><table class="space-top"><thead><tr><th>From</th><th>To</th><th>Reason</th><th>Status</th><th>Admin Comment</th></tr></thead><tbody>${leaves.map(l=>`<tr><td>${l.fromDate}</td><td>${l.toDate}</td><td>${l.reason}</td><td><span class="badge ${l.status==="approved"?"badge-ok":l.status==="denied"?"badge-danger":"badge-warn"}">${l.status}</span></td><td>${l.adminComment||"-"}</td></tr>`).join("")}</tbody></table></div>`);}

async function reportsView(){const d=new Date(),m=d.getMonth()+1,y=d.getFullYear();const [monthly,departments,yearly]=await Promise.all([api(`/reports/monthly?month=${m}&year=${y}`),api(`/reports/department?month=${m}&year=${y}`),api(`/reports/yearly?year=${y}`)]);return layout(`<div class="header"><div><h2>Reports</h2><div class="muted">Monthly payroll and department summary</div></div></div><div class="grid-4"><div class="card stat"><div class="muted">Employees Paid</div><div class="value">${monthly.totalEmployeesPaid}</div></div><div class="card stat"><div class="muted">Gross Payroll</div><div class="value">${formatCurrency(monthly.totalGrossSalary)}</div></div><div class="card stat"><div class="muted">Total Deductions</div><div class="value">${formatCurrency(monthly.totalDeductions)}</div></div><div class="card stat"><div class="muted">Net Payroll</div><div class="value">${formatCurrency(monthly.totalNetSalary)}</div></div></div><div class="grid-2 space-top"><div class="card section"><h3>Department Report</h3><table class="space-top"><thead><tr><th>Department</th><th>Employees</th><th>Net Salary</th></tr></thead><tbody>${departments.map(x=>`<tr><td>${x.department}</td><td>${x.employeeCount}</td><td>${formatCurrency(x.totalNetSalary)}</td></tr>`).join("")}</tbody></table></div><div class="card section"><h3>Yearly Trend</h3><table class="space-top"><thead><tr><th>Month</th><th>Employees</th><th>Net</th></tr></thead><tbody>${yearly.map(x=>`<tr><td>${x.month}/${x.year}</td><td>${x.totalEmployeesPaid}</td><td>${formatCurrency(x.totalNetSalary)}</td></tr>`).join("")}</tbody></table></div></div>`);}

async function render(){setRoute();if(!state.user){authView();wireEvents();return;}if(isStaff()&&["employees","staff","reports"].includes(state.route)){state.route="dashboard";state.routeParam=null;}try{let html="";if(state.route==="dashboard")html=await dashboardView();else if(state.route==="employees"&&(state.routeParam==="new"||Number(state.routeParam)))html=await employeeFormView();else if(state.route==="employees")html=await employeesView();else if(state.route==="attendance")html=await attendanceView();else if(state.route==="payroll"&&Number(state.routeParam))html=await payrollDetailView();else if(state.route==="payroll")html=await payrollView();else if(state.route==="leaves")html=await leavesView();else if(state.route==="reports")html=await reportsView();else html=await dashboardView();appEl.innerHTML=html;wireEvents();}catch(err){appEl.innerHTML=layout(`<div class="card section"><h3>Error</h3><div class="msg error">${err.message}</div></div>`);wireEvents();}}
function wireEvents(){
  if(liveDateTimer){clearInterval(liveDateTimer);liveDateTimer=null;}
  const tabLogin=document.getElementById("tab-login");
  const tabRegister=document.getElementById("tab-register");
  const loginPanel=document.getElementById("login-form");
  const registerPanel=document.getElementById("register-form");
  function showAuth(which){
    if(!tabLogin||!tabRegister||!loginPanel||!registerPanel)return;
    const login=which==="login";
    tabLogin.classList.toggle("active",login);
    tabRegister.classList.toggle("active",!login);
    loginPanel.classList.toggle("hidden",!login);
    registerPanel.classList.toggle("hidden",login);
  }
  if(tabLogin)tabLogin.addEventListener("click",()=>showAuth("login"));
  if(tabRegister)tabRegister.addEventListener("click",()=>showAuth("register"));

  const loginForm=document.getElementById("login-form");
  if(loginForm){loginForm.addEventListener("submit",async(e)=>{e.preventDefault();const username=document.getElementById("username").value.trim();const password=document.getElementById("password").value;const role=document.getElementById("login-role").value;const msg=document.getElementById("login-msg");msg.textContent="";try{await api("/auth/login",{method:"POST",body:JSON.stringify({username,password,role})});await boot();}catch(err){msg.textContent=err.message;}});}

  const registerForm=document.getElementById("register-form");
  if(registerForm){registerForm.addEventListener("submit",async(e)=>{e.preventDefault();const fd=new FormData(registerForm);const body=Object.fromEntries(fd.entries());const msg=document.getElementById("register-msg");msg.className="msg";msg.textContent="";try{const res=await api("/auth/register",{method:"POST",body:JSON.stringify(body)});msg.className="msg ok";msg.textContent=res.message||"Registration request submitted.";registerForm.reset();}catch(err){msg.className="msg error";msg.textContent=err.message;}});}

  const logoutBtn=document.getElementById("logout-btn");if(logoutBtn){logoutBtn.addEventListener("click",async()=>{await api("/auth/logout",{method:"POST"});state.user=null;window.location.hash="";render();});}

  document.querySelectorAll(".del-emp").forEach(el=>{el.addEventListener("click",async()=>{if(!confirm("Delete employee?"))return;await api(`/employees/${el.dataset.id}`,{method:"DELETE"});render();});});
  const openPendingRequests=document.getElementById("open-pending-requests");if(openPendingRequests){openPendingRequests.addEventListener("click",()=>toggleModal("pending-requests-modal",true));}
  const closePendingRequests=document.getElementById("close-pending-requests");if(closePendingRequests){closePendingRequests.addEventListener("click",()=>toggleModal("pending-requests-modal",false));}
  document.querySelectorAll(".decide-req").forEach(el=>{el.addEventListener("click",async()=>{const msg=document.getElementById("pending-requests-msg");const id=Number(el.dataset.id);const decision=el.dataset.decision;const adminComment=prompt(`Optional comment for ${decision}:`)||"";try{await api(`/staff-registration-requests/${id}/decision`,{method:"PUT",body:JSON.stringify({decision,adminComment})});msg.className="msg ok";msg.textContent=`Request ${decision}.`;render();}catch(err){msg.className="msg error";msg.textContent=err.message;}});});

  const empForm=document.getElementById("emp-form");
  if(empForm){empForm.addEventListener("submit",async(e)=>{e.preventDefault();const fd=new FormData(empForm);const body=Object.fromEntries(fd.entries());["baseSalary","allowance","taxRate","pfRate","healthInsuranceRate","overtimeRate","paidLeaveBalance"].forEach(k=>{body[k]=Number(body[k]||0);});try{if(state.routeParam&&state.routeParam!=="new")await api(`/employees/${state.routeParam}`,{method:"PUT",body:JSON.stringify(body)});else await api("/employees",{method:"POST",body:JSON.stringify(body)});window.location.hash="#/employees";}catch(err){const msg=document.getElementById("emp-msg");msg.className="msg error";msg.textContent=err.message;}});}

  const attForm=document.getElementById("att-form");
  if(attForm){attForm.addEventListener("submit",async(e)=>{e.preventDefault();const fd=new FormData(attForm);const body=Object.fromEntries(fd.entries());if(isAdmin())body.employeeId=Number(body.employeeId);else delete body.employeeId;body.isPaidLeave=body.isPaidLeave==="true";body.hoursWorked=body.hoursWorked?Number(body.hoursWorked):null;body.overtimeHours=Number(body.overtimeHours||0);try{await api("/attendance",{method:"POST",body:JSON.stringify(body)});render();}catch(err){const msg=document.getElementById("att-msg");msg.className="msg error";msg.textContent=err.message;}});}

  document.querySelectorAll(".del-att").forEach(el=>{el.addEventListener("click",async()=>{if(!confirm("Delete attendance entry?"))return;await api(`/attendance/${el.dataset.id}`,{method:"DELETE"});render();});});

  const runPayroll=document.getElementById("run-payroll");
  if(runPayroll){runPayroll.addEventListener("click",async()=>{const d=new Date();const msg=document.getElementById("payroll-msg");try{await api("/payroll",{method:"POST",body:JSON.stringify({month:d.getMonth()+1,year:d.getFullYear()})});msg.className="msg ok";msg.textContent="Payroll generated successfully.";render();}catch(err){msg.className="msg error";msg.textContent=err.message;}});}

  const bonusForm=document.getElementById("bonus-form");
  if(bonusForm&&state.route==="payroll"&&Number(state.routeParam)&&isAdmin()){bonusForm.addEventListener("submit",async(e)=>{e.preventDefault();const fd=new FormData(bonusForm);const body={bonus:Number(fd.get("bonus")||0),bonusType:String(fd.get("bonusType")||"")};const msg=document.getElementById("detail-msg");try{await api(`/payroll/${state.routeParam}`,{method:"PUT",body:JSON.stringify(body)});msg.className="msg ok";msg.textContent="Bonus updated.";render();}catch(err){msg.className="msg error";msg.textContent=err.message;}});}

  const markPaid=document.getElementById("mark-paid");
  if(markPaid&&state.route==="payroll"&&Number(state.routeParam)&&isAdmin()){markPaid.addEventListener("click",async()=>{const msg=document.getElementById("detail-msg");try{await api(`/payroll/${state.routeParam}`,{method:"PUT",body:JSON.stringify({status:"paid"})});msg.className="msg ok";msg.textContent="Payroll marked as paid.";render();}catch(err){msg.className="msg error";msg.textContent=err.message;}});}

  const leaveForm=document.getElementById("leave-form");
  if(leaveForm){leaveForm.addEventListener("submit",async(e)=>{e.preventDefault();const fd=new FormData(leaveForm);const body=Object.fromEntries(fd.entries());const msg=document.getElementById("leave-msg");try{await api("/leaves",{method:"POST",body:JSON.stringify(body)});msg.className="msg ok";msg.textContent="Leave request submitted.";render();}catch(err){msg.className="msg error";msg.textContent=err.message;}});}

  const liveDateInput=document.getElementById("staff-live-date");
  if(liveDateInput&&isStaff()){const updateDate=()=>{liveDateInput.value=todayIsoDate();};updateDate();liveDateTimer=setInterval(updateDate,60000);}

  const markInBtn=document.getElementById("staff-mark-in");
  if(markInBtn&&isStaff()){markInBtn.addEventListener("click",async()=>{const msg=document.getElementById("att-msg");try{await api("/attendance/mark-in",{method:"POST"});msg.className="msg ok";msg.textContent="Marked in successfully.";render();}catch(err){msg.className="msg error";msg.textContent=err.message;}});}

  const markOutBtn=document.getElementById("staff-mark-out");
  if(markOutBtn&&isStaff()){markOutBtn.addEventListener("click",async()=>{const msg=document.getElementById("att-msg");try{await api("/attendance/mark-out",{method:"POST"});msg.className="msg ok";msg.textContent="Marked out successfully.";render();}catch(err){msg.className="msg error";msg.textContent=err.message;}});}
  document.querySelectorAll(".view-attendance").forEach(btn=>{btn.addEventListener("click",async()=>{adminAttendanceModalState.employeeId=Number(btn.dataset.id);adminAttendanceModalState.employeeName=btn.dataset.name||"";const title=document.getElementById("admin-att-title");if(title)title.textContent=`Attendance: ${adminAttendanceModalState.employeeName}`;toggleModal("admin-attendance-modal",true);await loadAdminAttendanceCalendar();});});
  const closeAdminModal=document.getElementById("close-admin-attendance-modal");if(closeAdminModal){closeAdminModal.addEventListener("click",()=>toggleModal("admin-attendance-modal",false));}
  const loadAdminAttendanceBtn=document.getElementById("admin-att-load");if(loadAdminAttendanceBtn){loadAdminAttendanceBtn.addEventListener("click",loadAdminAttendanceCalendar);}
  const exportAdminAttendanceBtn=document.getElementById("admin-att-export");if(exportAdminAttendanceBtn){exportAdminAttendanceBtn.addEventListener("click",()=>{if(!adminAttendanceModalState.employeeId)return;const month=Number(document.getElementById("admin-att-month")?.value||0);const year=Number(document.getElementById("admin-att-year")?.value||0);window.open(`${API_BASE}/api/attendance/export?employeeId=${adminAttendanceModalState.employeeId}&month=${month}&year=${year}`,"_blank");});}
  document.querySelectorAll(".del-staff").forEach(btn=>{btn.addEventListener("click",async()=>{if(!confirm(`Delete staff member ${btn.dataset.name||""}?`))return;try{await api(`/staff/${btn.dataset.id}`,{method:"DELETE"});render();}catch(err){alert(err.message);}});});

  const downloadPayslipBtn=document.getElementById("download-payslip-pdf");
  if(downloadPayslipBtn&&state.route==="payroll"&&Number(state.routeParam)&&isStaff()){downloadPayslipBtn.addEventListener("click",async()=>{const msg=document.getElementById("detail-msg");try{const p=await api(`/payroll/${state.routeParam}`);const html=`<!doctype html><html><head><meta charset="utf-8"/><title>Payslip ${p.month}-${p.year}</title><style>body{font-family:Arial,sans-serif;padding:24px;color:#111827}h1{margin:0 0 6px}p{margin:0 0 18px;color:#4b5563}table{width:100%;border-collapse:collapse}td{border:1px solid #d1d5db;padding:10px}td:first-child{font-weight:600;background:#f9fafb}</style></head><body><h1>Nexus Engine Payslip</h1><p>${p.employeeName} - ${p.month}/${p.year}</p><table><tbody><tr><td>Base Salary</td><td>${formatCurrency(p.baseSalary)}</td></tr><tr><td>Allowance</td><td>${formatCurrency(p.allowance)}</td></tr><tr><td>Bonus</td><td>${formatCurrency(p.bonus)}</td></tr><tr><td>Overtime Pay</td><td>${formatCurrency(p.overtimePay)}</td></tr><tr><td>Leave Deduction</td><td>${formatCurrency(p.leaveDeduction)}</td></tr><tr><td>Tax Deduction</td><td>${formatCurrency(p.taxDeduction)}</td></tr><tr><td>PF Deduction</td><td>${formatCurrency(p.pfDeduction)}</td></tr><tr><td>Health Deduction</td><td>${formatCurrency(p.healthDeduction)}</td></tr><tr><td>Net Salary</td><td>${formatCurrency(p.netSalary)}</td></tr></tbody></table></body></html>`;const frame=document.createElement("iframe");frame.style.position="fixed";frame.style.right="0";frame.style.bottom="0";frame.style.width="0";frame.style.height="0";frame.style.border="0";document.body.appendChild(frame);const doc=frame.contentWindow.document;doc.open();doc.write(html);doc.close();setTimeout(()=>{frame.contentWindow.focus();frame.contentWindow.print();setTimeout(()=>document.body.removeChild(frame),1200);},300);msg.className="msg ok";msg.textContent="Print dialog opened. Choose Save as PDF.";}catch(err){msg.className="msg error";msg.textContent=err.message;}});}

  document.querySelectorAll(".leave-action").forEach(el=>{el.addEventListener("click",async()=>{const leaveId=Number(el.dataset.id);const status=el.dataset.status;const adminComment=prompt(`Optional comment for ${status}:`)||"";const msg=document.getElementById("leave-msg");try{await api(`/leaves/${leaveId}/decision`,{method:"PUT",body:JSON.stringify({status,adminComment})});msg.className="msg ok";msg.textContent=`Leave request ${status}.`;render();}catch(err){msg.className="msg error";msg.textContent=err.message;}});});
}

async function boot(){try{state.user=await api("/auth/me");}catch{state.user=null;}await render();}
window.addEventListener("hashchange",render);
boot();
