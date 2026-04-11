import { useState, useEffect } from "react";
import { useLocation, useParams } from "wouter";
import { useCreateEmployee, useUpdateEmployee, useGetEmployee, getGetEmployeeQueryKey, getListEmployeesQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { ArrowLeft, Briefcase, Mail, User, Banknote, Calendar, BadgeCheck, Phone, CreditCard, FileText, Gift } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { format } from "date-fns";

export default function EmployeeForm() {
  const [, setLocation] = useLocation();
  const params = useParams();
  const isEditing = params.id && params.id !== "add";
  const employeeId = isEditing ? parseInt(params.id as string, 10) : undefined;

  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [formData, setFormData] = useState({
    name: "",
    email: "",
    department: "",
    position: "",
    baseSalary: "",
    allowance: "0",
    joinDate: format(new Date(), "yyyy-MM-dd"),
    status: "active" as "active" | "inactive",
    phone: "",
    bankAccount: "",
    taxId: "",
  });

  const { data: employee, isLoading: isLoadingEmployee } = useGetEmployee(
    employeeId as number,
    { query: { enabled: !!employeeId, queryKey: getGetEmployeeQueryKey(employeeId as number) } }
  );

  useEffect(() => {
    if (employee && isEditing) {
      setFormData({
        name: employee.name,
        email: employee.email,
        department: employee.department,
        position: employee.position,
        baseSalary: employee.baseSalary.toString(),
        allowance: (employee.allowance ?? 0).toString(),
        joinDate: format(new Date(employee.joinDate), "yyyy-MM-dd"),
        status: employee.status as "active" | "inactive",
        phone: employee.phone ?? "",
        bankAccount: employee.bankAccount ?? "",
        taxId: employee.taxId ?? "",
      });
    }
  }, [employee, isEditing]);

  const createMutation = useCreateEmployee({
    mutation: {
      onSuccess: () => {
        toast({ title: "Employee created", description: "New employee added to the directory." });
        queryClient.invalidateQueries({ queryKey: getListEmployeesQueryKey() });
        setLocation("/employees");
      },
      onError: (err: any) => {
        toast({ title: "Error", description: err.error || "Failed to create employee.", variant: "destructive" });
      }
    }
  });

  const updateMutation = useUpdateEmployee({
    mutation: {
      onSuccess: () => {
        toast({ title: "Employee updated", description: "Changes saved successfully." });
        if (employeeId) queryClient.invalidateQueries({ queryKey: getGetEmployeeQueryKey(employeeId) });
        queryClient.invalidateQueries({ queryKey: getListEmployeesQueryKey() });
        setLocation("/employees");
      },
      onError: (err: any) => {
        toast({ title: "Error", description: err.error || "Failed to update employee.", variant: "destructive" });
      }
    }
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      ...formData,
      baseSalary: parseFloat(formData.baseSalary),
      allowance: parseFloat(formData.allowance) || 0,
      phone: formData.phone || null,
      bankAccount: formData.bankAccount || null,
      taxId: formData.taxId || null,
    };
    if (isEditing && employeeId) {
      updateMutation.mutate({ id: employeeId, data: payload });
    } else {
      createMutation.mutate({ data: payload });
    }
  };

  const isPending = createMutation.isPending || updateMutation.isPending;

  if (isEditing && isLoadingEmployee) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <div className="h-8 w-8 rounded-full border-4 border-primary border-t-transparent animate-spin"></div>
      </div>
    );
  }

  const field = (id: string, label: string, icon: React.ReactNode, input: React.ReactNode) => (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <span className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground">{icon}</span>
        {input}
      </div>
    </div>
  );

  return (
    <div className="max-w-2xl mx-auto space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex items-center gap-4">
        <Button variant="outline" size="icon" onClick={() => setLocation("/employees")} className="shrink-0 rounded-full">
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-gray-900 dark:text-white">
            {isEditing ? "Edit Employee" : "Add Employee"}
          </h2>
          <p className="text-muted-foreground text-sm">
            {isEditing ? "Update existing personnel records." : "Enter details for the new team member."}
          </p>
        </div>
      </div>

      <Card className="border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden">
        <div className="h-2 bg-gradient-to-r from-primary to-primary/60"></div>
        <form onSubmit={handleSubmit}>
          <CardContent className="p-6 md:p-8 space-y-6">

            {/* Section: Personal Info */}
            <div>
              <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-4">Personal Information</h3>
              <div className="grid gap-4 md:grid-cols-2">
                {field("name", "Full Name", <User className="h-4 w-4" />,
                  <Input id="name" required value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} className="pl-9" placeholder="John Doe" />
                )}
                {field("email", "Email Address", <Mail className="h-4 w-4" />,
                  <Input id="email" type="email" required value={formData.email} onChange={e => setFormData({ ...formData, email: e.target.value })} className="pl-9" placeholder="john@example.com" />
                )}
                {field("phone", "Phone Number", <Phone className="h-4 w-4" />,
                  <Input id="phone" type="tel" value={formData.phone} onChange={e => setFormData({ ...formData, phone: e.target.value })} className="pl-9" placeholder="+1 555 000 0000" />
                )}
                {field("taxId", "Tax / PAN ID", <FileText className="h-4 w-4" />,
                  <Input id="taxId" value={formData.taxId} onChange={e => setFormData({ ...formData, taxId: e.target.value })} className="pl-9" placeholder="e.g. ABCDE1234F" />
                )}
              </div>
            </div>

            <Separator />

            {/* Section: Job Details */}
            <div>
              <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-4">Job Details</h3>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="department">Department</Label>
                  <div className="relative">
                    <Briefcase className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground z-10" />
                    <Select value={formData.department} onValueChange={(val) => setFormData({ ...formData, department: val })}>
                      <SelectTrigger id="department" className="pl-9">
                        <SelectValue placeholder="Select department" />
                      </SelectTrigger>
                      <SelectContent>
                        {["Engineering", "Product", "Design", "Marketing", "Sales", "HR", "Finance", "Operations"].map(d => (
                          <SelectItem key={d} value={d}>{d}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {field("position", "Position Title", <Briefcase className="h-4 w-4" />,
                  <Input id="position" required value={formData.position} onChange={e => setFormData({ ...formData, position: e.target.value })} className="pl-9" placeholder="e.g. Senior Developer" />
                )}

                {field("joinDate", "Join Date", <Calendar className="h-4 w-4" />,
                  <Input id="joinDate" type="date" required value={formData.joinDate} onChange={e => setFormData({ ...formData, joinDate: e.target.value })} className="pl-9" />
                )}

                <div className="space-y-2">
                  <Label htmlFor="status">Status</Label>
                  <div className="relative">
                    <BadgeCheck className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground z-10" />
                    <Select value={formData.status} onValueChange={(val: "active" | "inactive") => setFormData({ ...formData, status: val })}>
                      <SelectTrigger id="status" className="pl-9">
                        <SelectValue placeholder="Select status" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="active">Active</SelectItem>
                        <SelectItem value="inactive">Inactive</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
            </div>

            <Separator />

            {/* Section: Compensation */}
            <div>
              <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-4">Compensation</h3>
              <div className="grid gap-4 md:grid-cols-2">
                {field("baseSalary", "Base Salary (Annual)", <Banknote className="h-4 w-4" />,
                  <Input id="baseSalary" type="number" min="0" step="1000" required value={formData.baseSalary} onChange={e => setFormData({ ...formData, baseSalary: e.target.value })} className="pl-9" placeholder="85000" />
                )}
                {field("allowance", "Monthly Allowance", <Gift className="h-4 w-4" />,
                  <Input id="allowance" type="number" min="0" step="100" value={formData.allowance} onChange={e => setFormData({ ...formData, allowance: e.target.value })} className="pl-9" placeholder="0" />
                )}
              </div>
              <p className="text-xs text-muted-foreground mt-2">
                Monthly allowance (housing, transport, etc.) is added on top of the pro-rated base salary each month.
              </p>
            </div>

            <Separator />

            {/* Section: Banking */}
            <div>
              <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-4">Banking Details</h3>
              <div className="grid gap-4">
                {field("bankAccount", "Bank Account / IBAN", <CreditCard className="h-4 w-4" />,
                  <Input id="bankAccount" value={formData.bankAccount} onChange={e => setFormData({ ...formData, bankAccount: e.target.value })} className="pl-9" placeholder="e.g. GB82 WEST 1234 5698 7654 32" />
                )}
              </div>
              <p className="text-xs text-muted-foreground mt-2">Used for payslip records only.</p>
            </div>

          </CardContent>
          <CardFooter className="px-6 md:px-8 py-4 bg-gray-50 dark:bg-gray-900/50 border-t border-gray-100 dark:border-gray-800 flex justify-end gap-3">
            <Button type="button" variant="outline" onClick={() => setLocation("/employees")} disabled={isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? "Saving..." : "Save Employee"}
            </Button>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}
