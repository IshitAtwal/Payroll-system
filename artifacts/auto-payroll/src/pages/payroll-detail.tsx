import { useLocation, useParams } from "wouter";
import { useGetPayroll, useUpdatePayroll, getGetPayrollQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, Printer, Building2, CheckCircle2 } from "lucide-react";
import { format } from "date-fns";
import { useToast } from "@/hooks/use-toast";

export default function PayrollDetail() {
  const [, setLocation] = useLocation();
  const params = useParams();
  const id = parseInt(params.id as string, 10);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: payslip, isLoading } = useGetPayroll(id, {
    query: { enabled: !!id, queryKey: getGetPayrollQueryKey(id) }
  });

  const updateMutation = useUpdatePayroll({
    mutation: {
      onSuccess: () => {
        toast({ title: "Status Updated", description: "Payslip marked as paid." });
        queryClient.invalidateQueries({ queryKey: getGetPayrollQueryKey(id) });
      },
      onError: (err: any) => {
        toast({ title: "Error", description: err.error || "Failed to update status.", variant: "destructive" });
      }
    }
  });

  const handleMarkAsPaid = () => {
    updateMutation.mutate({ id, data: { status: "paid" } });
  };

  const handlePrint = () => {
    window.print();
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(amount);
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <div className="h-8 w-8 rounded-full border-4 border-primary border-t-transparent animate-spin"></div>
      </div>
    );
  }

  if (!payslip) {
    return (
      <div className="text-center py-12">
        <h2 className="text-xl font-semibold">Payslip not found</h2>
        <Button variant="link" onClick={() => setLocation("/payroll")} className="mt-4">Return to Payroll</Button>
      </div>
    );
  }

  // Type assertion since API spec says PayrollDetail extends Payroll but Orval generated useGetPayroll to return Payroll
  // In reality, the backend route /api/payroll/:id returns a full PayrollDetail.
  const detail = payslip as any;

  return (
    <div className="max-w-3xl mx-auto space-y-6 animate-in fade-in duration-500 pb-12">
      <div className="flex items-center justify-between print:hidden">
        <Button variant="outline" size="sm" onClick={() => setLocation("/payroll")} className="gap-2">
          <ArrowLeft className="h-4 w-4" />
          Back to List
        </Button>
        <div className="flex gap-2">
          {payslip.status === "pending" && (
            <Button 
              variant="default" 
              className="gap-2 bg-emerald-600 hover:bg-emerald-700" 
              onClick={handleMarkAsPaid}
              disabled={updateMutation.isPending}
            >
              <CheckCircle2 className="h-4 w-4" />
              Mark as Paid
            </Button>
          )}
          <Button variant="outline" onClick={handlePrint} className="gap-2">
            <Printer className="h-4 w-4" />
            Print
          </Button>
        </div>
      </div>

      <Card className="print:shadow-none print:border-none print:p-0 shadow-lg border-gray-200 dark:border-gray-800 overflow-hidden bg-white dark:bg-gray-950">
        <div className="h-4 bg-primary print:bg-gray-800"></div>
        <CardContent className="p-8 md:p-12">
          {/* Header */}
          <div className="flex justify-between items-start mb-12 border-b pb-8 border-gray-100 dark:border-gray-800">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 bg-primary/10 rounded-xl flex items-center justify-center">
                <Building2 className="h-6 w-6 text-primary" />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-gray-100">Auto Payroll</h1>
                <p className="text-sm text-muted-foreground">Official Payslip</p>
              </div>
            </div>
            <div className="text-right">
              <h2 className="text-lg font-semibold uppercase tracking-wider text-muted-foreground">
                {format(new Date(payslip.year, payslip.month - 1), "MMMM yyyy")}
              </h2>
              <div className="mt-2">
                <Badge 
                  variant={payslip.status === 'paid' ? 'default' : 'outline'} 
                  className={`print:text-black print:border-black ${payslip.status === 'pending' ? 'text-amber-600 border-amber-200' : 'bg-emerald-100 text-emerald-800 border-emerald-200 hover:bg-emerald-100'}`}
                >
                  {payslip.status}
                </Badge>
              </div>
              {payslip.paidAt && (
                <p className="text-xs text-muted-foreground mt-1">
                  Paid on {format(new Date(payslip.paidAt), "MMM d, yyyy")}
                </p>
              )}
            </div>
          </div>

          {/* Employee Details */}
          <div className="grid grid-cols-2 gap-8 mb-12">
            <div>
              <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-4 border-b pb-2">Employee Information</h3>
              <div className="space-y-2">
                <div className="grid grid-cols-3">
                  <span className="text-sm text-muted-foreground">Name</span>
                  <span className="text-sm font-medium col-span-2">{payslip.employeeName}</span>
                </div>
                <div className="grid grid-cols-3">
                  <span className="text-sm text-muted-foreground">ID</span>
                  <span className="text-sm font-medium col-span-2 font-mono">EMP-{payslip.employeeId.toString().padStart(4, '0')}</span>
                </div>
                <div className="grid grid-cols-3">
                  <span className="text-sm text-muted-foreground">Department</span>
                  <span className="text-sm font-medium col-span-2">{payslip.department}</span>
                </div>
              </div>
            </div>
            
            {detail.attendanceBreakdown && (
              <div>
                <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-4 border-b pb-2">Attendance Summary</h3>
                <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                  <div className="flex justify-between">
                    <span className="text-sm text-muted-foreground">Present</span>
                    <span className="text-sm font-medium text-emerald-600">{detail.attendanceBreakdown.present} days</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-sm text-muted-foreground">Absent</span>
                    <span className="text-sm font-medium text-rose-600">{detail.attendanceBreakdown.absent} days</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-sm text-muted-foreground">Half Day</span>
                    <span className="text-sm font-medium text-amber-600">{detail.attendanceBreakdown.halfDay} days</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-sm text-muted-foreground">Leave</span>
                    <span className="text-sm font-medium text-blue-600">{detail.attendanceBreakdown.leave} days</span>
                  </div>
                </div>
                <div className="mt-3 pt-2 border-t border-gray-100 dark:border-gray-800 flex justify-between">
                   <span className="text-sm font-medium">Effective Working Days</span>
                   <span className="text-sm font-bold">{payslip.daysWorked} / {payslip.totalDays}</span>
                </div>
              </div>
            )}
          </div>

          {/* Salary Details */}
          <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-4 border-b pb-2">Earnings & Deductions</h3>
          
          <div className="bg-gray-50 dark:bg-gray-900 rounded-lg p-6 mb-8 border border-gray-100 dark:border-gray-800 print:bg-white print:border-black print:border-2">
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <span className="text-sm">Base Salary (Monthly Rate)</span>
                <span className="text-sm text-muted-foreground">{formatCurrency(payslip.baseSalary)}</span>
              </div>
              <div className="flex justify-between items-center pb-4 border-b border-gray-200 dark:border-gray-800">
                <span className="text-sm font-medium">Gross Earnings <span className="text-xs text-muted-foreground font-normal ml-2">(Pro-rated for days worked)</span></span>
                <span className="text-sm font-medium">{formatCurrency(payslip.grossSalary)}</span>
              </div>
              
              <div className="flex justify-between items-center text-red-600 dark:text-red-400">
                <span className="text-sm">Deductions (Unpaid leaves & Absences)</span>
                <span className="text-sm">-{formatCurrency(payslip.deductions)}</span>
              </div>
            </div>
            
            <div className="mt-6 pt-4 border-t-2 border-gray-200 dark:border-gray-800 flex justify-between items-center">
              <span className="text-lg font-bold text-gray-900 dark:text-white print:text-black">Net Pay</span>
              <span className="text-2xl font-bold text-primary print:text-black">{formatCurrency(payslip.netSalary)}</span>
            </div>
          </div>

          <div className="text-center mt-12 text-xs text-muted-foreground">
            <p>This is a system generated document and does not require a signature.</p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
