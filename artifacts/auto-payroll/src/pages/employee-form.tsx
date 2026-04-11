import { useState, useEffect } from "react";
import { useLocation, useParams } from "wouter";
import { useCreateEmployee, useUpdateEmployee, useGetEmployee, getGetEmployeeQueryKey, getListEmployeesQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowLeft, Briefcase, Mail, User, Banknote, Calendar, BadgeCheck } from "lucide-react";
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
    joinDate: format(new Date(), "yyyy-MM-dd"),
    status: "active" as "active" | "inactive"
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
        joinDate: format(new Date(employee.joinDate), "yyyy-MM-dd"),
        status: employee.status as "active" | "inactive"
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
        if (employeeId) {
          queryClient.invalidateQueries({ queryKey: getGetEmployeeQueryKey(employeeId) });
        }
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
      baseSalary: parseFloat(formData.baseSalary)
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
            <div className="grid gap-6 md:grid-cols-2">
              <div className="space-y-2 col-span-2 md:col-span-1">
                <Label htmlFor="name">Full Name</Label>
                <div className="relative">
                  <User className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input 
                    id="name" 
                    required 
                    value={formData.name} 
                    onChange={e => setFormData({...formData, name: e.target.value})} 
                    className="pl-9" 
                    placeholder="John Doe" 
                  />
                </div>
              </div>
              
              <div className="space-y-2 col-span-2 md:col-span-1">
                <Label htmlFor="email">Email Address</Label>
                <div className="relative">
                  <Mail className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input 
                    id="email" 
                    type="email" 
                    required 
                    value={formData.email} 
                    onChange={e => setFormData({...formData, email: e.target.value})} 
                    className="pl-9" 
                    placeholder="john@example.com" 
                  />
                </div>
              </div>

              <div className="space-y-2 col-span-2 md:col-span-1">
                <Label htmlFor="department">Department</Label>
                <div className="relative">
                  <Briefcase className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground z-10" />
                  <Select value={formData.department} onValueChange={(val) => setFormData({...formData, department: val})}>
                    <SelectTrigger id="department" className="pl-9">
                      <SelectValue placeholder="Select department" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Engineering">Engineering</SelectItem>
                      <SelectItem value="Product">Product</SelectItem>
                      <SelectItem value="Design">Design</SelectItem>
                      <SelectItem value="Marketing">Marketing</SelectItem>
                      <SelectItem value="Sales">Sales</SelectItem>
                      <SelectItem value="HR">HR</SelectItem>
                      <SelectItem value="Finance">Finance</SelectItem>
                      <SelectItem value="Operations">Operations</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2 col-span-2 md:col-span-1">
                <Label htmlFor="position">Position Title</Label>
                <Input 
                  id="position" 
                  required 
                  value={formData.position} 
                  onChange={e => setFormData({...formData, position: e.target.value})} 
                  placeholder="e.g. Senior Developer" 
                />
              </div>

              <div className="space-y-2 col-span-2 md:col-span-1">
                <Label htmlFor="baseSalary">Base Salary (Annual)</Label>
                <div className="relative">
                  <Banknote className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input 
                    id="baseSalary" 
                    type="number" 
                    min="0" 
                    step="1000" 
                    required 
                    value={formData.baseSalary} 
                    onChange={e => setFormData({...formData, baseSalary: e.target.value})} 
                    className="pl-9" 
                    placeholder="85000" 
                  />
                </div>
              </div>

              <div className="space-y-2 col-span-2 md:col-span-1">
                <Label htmlFor="joinDate">Join Date</Label>
                <div className="relative">
                  <Calendar className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input 
                    id="joinDate" 
                    type="date" 
                    required 
                    value={formData.joinDate} 
                    onChange={e => setFormData({...formData, joinDate: e.target.value})} 
                    className="pl-9" 
                  />
                </div>
              </div>

              <div className="space-y-2 col-span-2 md:col-span-1">
                <Label htmlFor="status">Status</Label>
                <div className="relative">
                  <BadgeCheck className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground z-10" />
                  <Select 
                    value={formData.status} 
                    onValueChange={(val: "active" | "inactive") => setFormData({...formData, status: val})}
                  >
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
