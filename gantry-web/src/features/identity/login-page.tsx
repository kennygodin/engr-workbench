import { useState, type FormEvent } from "react";
import { useNavigate, useLocation } from "react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLogin } from "./api";

/** Password login: the API sets an httpOnly session cookie on success (P19). */
export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "/";
  const login = useLogin();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setError("");
    login.mutate(
      { username, password },
      {
        onSuccess: () => navigate(from, { replace: true }),
        onError: (cause) => setError(cause.message),
      },
    );
  };

  return (
    <div className="bg-background flex min-h-svh items-center justify-center p-6">
      <form
        onSubmit={submit}
        className="border-border bg-card w-full max-w-sm space-y-4 border p-6"
      >
        <div>
          <h1 className="font-heading text-lg font-semibold">
            Sign in to Gantry
          </h1>
          <p className="text-muted-foreground mt-1 text-xs">
            Human approvals are recorded against your account.
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="login-username">Username</Label>
          <Input
            id="login-username"
            autoComplete="username"
            autoFocus
            value={username}
            onChange={(event) => setUsername(event.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="login-password">Password</Label>
          <Input
            id="login-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </div>
        {error ? <p className="text-destructive text-xs">{error}</p> : null}
        <Button type="submit" className="w-full" disabled={login.isPending}>
          {login.isPending ? "Signing in…" : "Sign in"}
        </Button>
      </form>
    </div>
  );
}
