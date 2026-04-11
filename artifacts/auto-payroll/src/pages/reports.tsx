import { useState } from "react";
import { useGetMonthlyReport, useGetDepartmentReport, useGetYearlyReport } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ChevronLeft, ChevronRight, BarChart3, TrendingUp, DollarSign, Users, Landmark, HeartPulse, Wallet } from "lucide-react";
import { format, subMonths, addMonths } from "date-fns";

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export default function Reports() {
  const [currentDate, setCurrentDate] = useState(new Date());
  const month = currentDate.getMonth() + 1;
  const year = currentDate.getFullYear();

  const { data: monthly, isLoading: loadingMonthly } = useGetMonthlyReport({ month, year });
  const { data: departments, isLoading: loadingDept } = useGetDepartmentReport({ month, year });
  const { data: yearly } = useGetYearlyReport({ year });

  const fmt = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(n);
  const fmtFull = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);

  const maxNetSalary = yearly ? Math.max(...yearly.map(m => m.totalNetSalary), 1) : 1;

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-white">Payroll Reports</h2>
          <p className="text-muted-foreground mt-1">Monthly summaries, tax collected, department breakdowns.</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" className="h-8 w-8 rounded-full" onClick={() => setCurrentDate(subMonths(currentDate, 1))}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-sm font-semibold w-36 text-center">{format(currentDate, "MMMM yyyy")}</span>
          <Button variant="outline" size="icon" className="h-8 w-8 rounded-full" onClick={() => setCurrentDate(addMonths(currentDate, 1))}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Summary Cards */}
      {loadingMonthly ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {[...Array(8)].map((_, i) => (
            <Card key={i} className="animate-pulse">
              <CardContent className="p-6">
                <div className="h-4 bg-gray-200 dark:bg-gray-800 rounded mb-3 w-2/3"></div>
                <div className="h-8 bg-gray-200 dark:bg-gray-800 rounded w-1/2"></div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : monthly ? (
        <>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <SummaryCard icon={<Users className="h-5 w-5 text-primary" />} label="Employees Paid" value={String(monthly.totalEmployeesPaid)}
              sub={<><span className="text-emerald-600">{monthly.paidCount} paid</span> · <span className="text-amber-500">{monthly.pendingCount} pending</span></>} />
            <SummaryCard icon={<DollarSign className="h-5 w-5 text-emerald-600" />} label="Total Net Salary" value={fmt(monthly.totalNetSalary)} sub={`Avg ${fmtFull(monthly.avgNetSalary)}`} />
            <SummaryCard icon={<Wallet className="h-5 w-5 text-blue-600" />} label="Gross Payroll" value={fmt(monthly.totalGrossSalary)} sub={`Allowances: ${fmt(monthly.totalAllowances)}`} />
            <SummaryCard icon={<TrendingUp className="h-5 w-5 text-orange-500" />} label="Total Bonus" value={fmt(monthly.totalBonus)} sub="One-time payments" />
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <SummaryCard icon={<Landmark className="h-5 w-5 text-red-600" />} label="Income Tax Collected" value={fmt(monthly.totalTaxDeduction)} sub="Progressive bracket tax" variant="deduction" />
            <SummaryCard icon={<BarChart3 className="h-5 w-5 text-purple-600" />} label="Provident Fund (5%)" value={fmt(monthly.totalPfDeduction)} sub="Employer contribution" variant="deduction" />
            <SummaryCard icon={<HeartPulse className="h-5 w-5 text-rose-500" />} label="Health Insurance (1.5%)" value={fmt(monthly.totalHealthDeduction)} sub="Health coverage" variant="deduction" />
          </div>

          {/* Total Deductions Summary */}
          <Card className="border-gray-200 dark:border-gray-800 shadow-sm">
            <CardContent className="p-6">
              <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div>
                  <p className="text-sm text-muted-foreground">Total Deductions ({format(currentDate, "MMMM yyyy")})</p>
                  <p className="text-2xl font-bold text-red-600 mt-1">{fmtFull(monthly.totalDeductions)}</p>
                </div>
                <div className="flex gap-8 text-sm">
                  <div className="text-center">
                    <p className="text-muted-foreground">Tax</p>
                    <p className="font-semibold">{fmtFull(monthly.totalTaxDeduction)}</p>
                  </div>
                  <div className="text-center">
                    <p className="text-muted-foreground">PF</p>
                    <p className="font-semibold">{fmtFull(monthly.totalPfDeduction)}</p>
                  </div>
                  <div className="text-center">
                    <p className="text-muted-foreground">Health</p>
                    <p className="font-semibold">{fmtFull(monthly.totalHealthDeduction)}</p>
                  </div>
                  <div className="text-center">
                    <p className="text-muted-foreground">Leave</p>
                    <p className="font-semibold">{fmtFull(monthly.totalLeaveDeduction)}</p>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </>
      ) : (
        <Card className="shadow-sm">
          <CardContent className="py-16 text-center text-muted-foreground">
            <BarChart3 className="h-12 w-12 mx-auto mb-4 text-gray-300 dark:text-gray-700" />
            <h3 className="text-lg font-medium text-foreground mb-1">No data for {format(currentDate, "MMMM yyyy")}</h3>
            <p className="text-sm">Generate payroll first to see the monthly report.</p>
          </CardContent>
        </Card>
      )}

      {/* Yearly Bar Chart */}
      {yearly && yearly.length > 0 && (
        <Card className="border-gray-200 dark:border-gray-800 shadow-sm">
          <CardHeader className="pb-3 border-b border-gray-100 dark:border-gray-800">
            <CardTitle className="text-base">{year} — Monthly Net Payroll Trend</CardTitle>
          </CardHeader>
          <CardContent className="p-6">
            <div className="flex items-end gap-2 h-40">
              {MONTH_NAMES.map((name, i) => {
                const monthNum = i + 1;
                const dataPoint = yearly.find(m => m.month === monthNum);
                const height = dataPoint ? Math.max(8, (dataPoint.totalNetSalary / maxNetSalary) * 100) : 0;
                const isCurrentMonth = monthNum === month;
                return (
                  <div key={name} className="flex-1 flex flex-col items-center gap-1">
                    <div className="w-full flex flex-col justify-end" style={{ height: "120px" }}>
                      {dataPoint ? (
                        <div
                          className={`w-full rounded-t-sm transition-all ${isCurrentMonth ? "bg-primary" : "bg-primary/30 dark:bg-primary/20"}`}
                          style={{ height: `${height}%` }}
                          title={`${name}: ${fmt(dataPoint.totalNetSalary)}`}
                        ></div>
                      ) : (
                        <div className="w-full h-1 bg-gray-100 dark:bg-gray-800 rounded"></div>
                      )}
                    </div>
                    <span className={`text-xs ${isCurrentMonth ? "font-bold text-primary" : "text-muted-foreground"}`}>{name}</span>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Department Breakdown */}
      <Card className="border-gray-200 dark:border-gray-800 shadow-sm">
        <CardHeader className="pb-3 border-b border-gray-100 dark:border-gray-800 bg-gray-50/30 dark:bg-gray-900/30">
          <CardTitle className="text-base">Department Breakdown — {format(currentDate, "MMMM yyyy")}</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loadingDept ? (
            <div className="p-8 flex justify-center">
              <div className="h-8 w-8 rounded-full border-4 border-primary border-t-transparent animate-spin"></div>
            </div>
          ) : departments && departments.length > 0 ? (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Department</TableHead>
                    <TableHead className="text-center">Headcount</TableHead>
                    <TableHead className="text-right">Gross Salary</TableHead>
                    <TableHead className="text-right">Bonus</TableHead>
                    <TableHead className="text-right">Tax Deducted</TableHead>
                    <TableHead className="text-right font-bold">Net Salary</TableHead>
                    <TableHead className="text-right">Avg Net</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {departments.map((dept) => (
                    <TableRow key={dept.department} className="hover:bg-gray-50 dark:hover:bg-gray-900/50">
                      <TableCell className="font-medium">
                        <Badge variant="outline" className="font-medium">{dept.department}</Badge>
                      </TableCell>
                      <TableCell className="text-center">{dept.employeeCount}</TableCell>
                      <TableCell className="text-right text-muted-foreground">{fmtFull(dept.totalGrossSalary)}</TableCell>
                      <TableCell className="text-right text-blue-600">{dept.totalBonus > 0 ? fmtFull(dept.totalBonus) : "—"}</TableCell>
                      <TableCell className="text-right text-red-500">{fmtFull(dept.totalTaxDeduction)}</TableCell>
                      <TableCell className="text-right font-bold">{fmtFull(dept.totalNetSalary)}</TableCell>
                      <TableCell className="text-right text-muted-foreground text-sm">{fmtFull(dept.avgNetSalary)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <div className="py-12 text-center text-muted-foreground text-sm">
              No department data for this month. Generate payroll first.
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function SummaryCard({ icon, label, value, sub, variant }: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: React.ReactNode;
  variant?: "deduction";
}) {
  return (
    <Card className={`shadow-sm border-gray-200 dark:border-gray-800 ${variant === "deduction" ? "bg-red-50/30 dark:bg-red-900/10" : ""}`}>
      <CardContent className="p-6">
        <div className="flex items-center gap-3 mb-3">
          <div className="h-9 w-9 rounded-lg bg-gray-100 dark:bg-gray-800 flex items-center justify-center shrink-0">
            {icon}
          </div>
          <span className="text-sm font-medium text-muted-foreground">{label}</span>
        </div>
        <p className={`text-2xl font-bold ${variant === "deduction" ? "text-red-600 dark:text-red-400" : "text-foreground"}`}>{value}</p>
        {sub && <p className="text-xs text-muted-foreground mt-1">{sub}</p>}
      </CardContent>
    </Card>
  );
}
