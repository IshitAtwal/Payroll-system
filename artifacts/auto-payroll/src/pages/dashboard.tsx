import { useGetDashboardSummary, useGetRecentPayroll, useGetAttendanceOverview } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Users, Banknote, CalendarClock, AlertCircle, Building2, UserCheck, UserX } from "lucide-react";
import { format } from "date-fns";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";

export default function Dashboard() {
  const currentMonth = new Date().getMonth() + 1;
  const currentYear = new Date().getFullYear();

  const { data: summary, isLoading: isLoadingSummary } = useGetDashboardSummary();
  const { data: recentPayroll, isLoading: isLoadingPayroll } = useGetRecentPayroll();
  const { data: attendanceOverview, isLoading: isLoadingAttendance } = useGetAttendanceOverview({
    month: currentMonth,
    year: currentYear
  });

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(amount);
  };

  if (isLoadingSummary || isLoadingPayroll || isLoadingAttendance) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-48 bg-gray-200 dark:bg-gray-800 rounded animate-pulse"></div>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <Card key={i} className="animate-pulse">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <div className="h-4 w-24 bg-gray-200 dark:bg-gray-800 rounded"></div>
                <div className="h-8 w-8 bg-gray-200 dark:bg-gray-800 rounded-full"></div>
              </CardHeader>
              <CardContent>
                <div className="h-8 w-16 bg-gray-200 dark:bg-gray-800 rounded mb-2"></div>
                <div className="h-3 w-32 bg-gray-200 dark:bg-gray-800 rounded"></div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div>
        <h2 className="text-3xl font-bold tracking-tight text-gray-900 dark:text-white">Dashboard</h2>
        <p className="text-muted-foreground mt-1">Overview of your organization's payroll and attendance.</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card className="hover-elevate transition-all border-l-4 border-l-blue-500">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total Employees</CardTitle>
            <div className="h-10 w-10 bg-blue-100 dark:bg-blue-900/30 rounded-full flex items-center justify-center">
              <Users className="h-5 w-5 text-blue-600 dark:text-blue-400" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{summary?.totalEmployees || 0}</div>
            <p className="text-xs text-muted-foreground mt-1">
              {summary?.activeEmployees || 0} active
            </p>
          </CardContent>
        </Card>

        <Card className="hover-elevate transition-all border-l-4 border-l-emerald-500">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Payroll This Month</CardTitle>
            <div className="h-10 w-10 bg-emerald-100 dark:bg-emerald-900/30 rounded-full flex items-center justify-center">
              <Banknote className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{formatCurrency(summary?.totalPayrollThisMonth || 0)}</div>
            <p className="text-xs text-muted-foreground mt-1">
              For {format(new Date(), 'MMMM yyyy')}
            </p>
          </CardContent>
        </Card>

        <Card className="hover-elevate transition-all border-l-4 border-l-amber-500">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Pending Payroll</CardTitle>
            <div className="h-10 w-10 bg-amber-100 dark:bg-amber-900/30 rounded-full flex items-center justify-center">
              <AlertCircle className="h-5 w-5 text-amber-600 dark:text-amber-400" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{summary?.pendingPayroll || 0}</div>
            <p className="text-xs text-muted-foreground mt-1">
              Awaiting processing
            </p>
          </CardContent>
        </Card>

        <Card className="hover-elevate transition-all border-l-4 border-l-indigo-500">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Attendance Today</CardTitle>
            <div className="h-10 w-10 bg-indigo-100 dark:bg-indigo-900/30 rounded-full flex items-center justify-center">
              <CalendarClock className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-4 mt-2">
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-emerald-500" />
                <span className="text-2xl font-bold">{summary?.presentToday || 0}</span>
              </div>
              <div className="flex items-center gap-2">
                <UserX className="h-4 w-4 text-rose-500" />
                <span className="text-2xl font-bold">{summary?.absentToday || 0}</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card className="col-span-1 shadow-sm border-gray-200 dark:border-gray-800">
          <CardHeader>
            <CardTitle>Recent Payroll Activity</CardTitle>
            <CardDescription>Latest processed payrolls</CardDescription>
          </CardHeader>
          <CardContent>
            {recentPayroll && recentPayroll.length > 0 ? (
              <div className="space-y-4">
                {recentPayroll.slice(0, 5).map((payroll) => (
                  <div key={payroll.id} className="flex items-center justify-between p-3 rounded-lg bg-gray-50/50 dark:bg-gray-900 border border-gray-100 dark:border-gray-800">
                    <div className="flex items-center gap-3">
                      <div className="h-9 w-9 rounded-full bg-primary/10 flex items-center justify-center text-primary font-medium text-sm">
                        {payroll.employeeName.charAt(0)}
                      </div>
                      <div>
                        <p className="text-sm font-medium">{payroll.employeeName}</p>
                        <p className="text-xs text-muted-foreground">{format(new Date(payroll.year, payroll.month - 1), 'MMMM yyyy')}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-medium">{formatCurrency(payroll.netSalary)}</p>
                      <Badge variant={payroll.status === 'paid' ? 'default' : 'secondary'} className="text-[10px] uppercase">
                        {payroll.status}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-8 text-center text-muted-foreground">
                <Banknote className="h-10 w-10 text-gray-300 dark:text-gray-700 mb-3" />
                <p>No recent payroll activity.</p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="col-span-1 shadow-sm border-gray-200 dark:border-gray-800">
          <CardHeader>
            <CardTitle>Attendance Overview</CardTitle>
            <CardDescription>For {format(new Date(currentYear, currentMonth - 1), 'MMMM yyyy')}</CardDescription>
          </CardHeader>
          <CardContent>
            {attendanceOverview && attendanceOverview.length > 0 ? (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Employee</TableHead>
                      <TableHead className="text-center">Present</TableHead>
                      <TableHead className="text-center">Absent</TableHead>
                      <TableHead className="text-center">Leave</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {attendanceOverview.slice(0, 5).map((record) => (
                      <TableRow key={record.employeeId}>
                        <TableCell className="font-medium">
                          <div className="flex items-center gap-2">
                            <span className="truncate max-w-[120px]">{record.employeeName}</span>
                          </div>
                        </TableCell>
                        <TableCell className="text-center">
                          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 text-xs font-medium">
                            {record.present}
                          </span>
                        </TableCell>
                        <TableCell className="text-center">
                          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400 text-xs font-medium">
                            {record.absent}
                          </span>
                        </TableCell>
                        <TableCell className="text-center">
                          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400 text-xs font-medium">
                            {record.leave}
                          </span>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-8 text-center text-muted-foreground">
                <CalendarClock className="h-10 w-10 text-gray-300 dark:text-gray-700 mb-3" />
                <p>No attendance records for this month.</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
