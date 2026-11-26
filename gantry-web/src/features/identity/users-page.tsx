import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/common/page-header";
import { ErrorBlock, LoadingBlock } from "@/components/common/query-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useCreateUser, useUsers } from "./api";

/** Admin-only account management; login itself lives at /login (P19). */
export function UsersPage() {
  const users = useUsers();
  const create = useCreateUser();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("checker");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    create.mutate(
      { name, password, role },
      {
        onSuccess: () => {
          setName("");
          setPassword("");
          toast.success("User created");
        },
        onError: (error) => toast.error(error.message),
      },
    );
  };

  if (users.isPending) return <LoadingBlock rows={4} />;
  if (users.error) return <ErrorBlock error={users.error} />;

  return (
    <>
      <PageHeader
        crumbs={[{ label: "Users" }]}
        title="Accounts"
        description="Passwords are stored as salted hashes; roles are enforced by the API."
      />
      <div className="grid gap-4 p-6 md:grid-cols-[1fr_320px]">
        <Card>
          <CardHeader>
            <CardTitle>Signed-in users</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.data?.map((user) => (
                  <TableRow key={user.id}>
                    <TableCell className="text-xs">{user.name}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{user.role}</Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground text-xs">
                      {new Date(user.createdAt).toLocaleDateString()}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>New account</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <Label htmlFor="user-name">Username</Label>
                <Input
                  id="user-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="user-password">Password</Label>
                <Input
                  id="user-password"
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="user-role">Role</Label>
                <select
                  id="user-role"
                  className="border-border bg-background h-8 border px-2 text-xs"
                  value={role}
                  onChange={(event) => setRole(event.target.value)}
                >
                  <option value="maker">maker</option>
                  <option value="checker">checker</option>
                  <option value="admin">admin</option>
                </select>
              </div>
              <Button
                type="submit"
                disabled={create.isPending || password.length < 8}
              >
                {create.isPending ? "Creating…" : "Create user"}
              </Button>
              <p className="text-muted-foreground text-[11px]">
                Checker accounts are read-only except approvals. Admins can
                change rollout policy, roll back deployments and manage users.
              </p>
            </form>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
