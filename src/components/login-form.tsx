"use client";

import { cn } from "cn";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

export function LoginForm({
  className,
  verificationError = false,
  ...props
}: React.ComponentPropsWithoutRef<"div"> & { verificationError?: boolean }) {
  const emailInput = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [verificationStatus, setVerificationStatus] = useState<string | null>(null);
  const [resendError, setResendError] = useState<string | null>(null);
  const router = useRouter();

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailInput.current?.reportValidity()) return;
    setIsResending(true);
    setVerificationStatus(null);
    setResendError(null);
    try {
      const { error } = await authClient.sendVerificationEmail({
        email,
        callbackURL: "/auth/login",
      });
      if (error) throw error;
      setVerificationStatus(
        "If this email needs verification, a link has been sent. Check your inbox.",
      );
    } catch {
      setResendError("Unable to send a verification link. Please try again.");
    } finally {
      setIsResending(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();

    setIsLoading(true);
    setError(null);

    try {
      const { error } = await authClient.signIn.email({
        email,
        password,
      });
      if (error) {
        setError(
          error.code === "EMAIL_NOT_VERIFIED"
            ? "Verify your email before logging in. Request a new link below if you need one."
            : error.message || "Unable to log in",
        );
        return;
      }
      router.push("/protected");
      router.refresh();
    } catch {
      setError("Unable to log in. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className={cn("flex flex-col gap-6", className)} {...props}>
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">Login</CardTitle>
          <CardDescription>Enter your email below to login to your account</CardDescription>
        </CardHeader>
        <CardContent>
          {verificationError && (
            <p role="alert" className="mb-4 text-sm text-red-500">
              This verification link is invalid or expired. Enter your email to request a new link
              below.
            </p>
          )}
          <form onSubmit={handleLogin}>
            <div className="flex flex-col gap-6">
              <div className="grid gap-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  ref={emailInput}
                  type="email"
                  name="email"
                  autoComplete="email"
                  placeholder="ciao@e-ducare.org"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div className="grid gap-2">
                <div className="flex items-center">
                  <Label htmlFor="password">Password</Label>
                  <Link
                    href="/auth/forgot-password"
                    className="ml-auto inline-block text-sm underline-offset-4 hover:underline"
                  >
                    Forgot your password?
                  </Link>
                </div>
                <div className="relative">
                  <Input
                    id="password"
                    type={isPasswordVisible ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pr-10"
                  />
                  {password.length > 0 && (
                    <button
                      type="button"
                      aria-label={isPasswordVisible ? "Hide password" : "Show password"}
                      aria-pressed={isPasswordVisible}
                      onClick={() => setIsPasswordVisible((visible) => !visible)}
                      className="absolute inset-y-0 right-0 flex items-center px-2.5 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                    >
                      {isPasswordVisible ? (
                        <EyeOff aria-hidden="true" className="size-4" />
                      ) : (
                        <Eye aria-hidden="true" className="size-4" />
                      )}
                    </button>
                  )}
                </div>
              </div>
              {error && (
                <p role="alert" className="text-sm text-red-500">
                  {error}
                </p>
              )}
              <Button type="submit" className="w-full" disabled={isLoading || isResending}>
                {isLoading ? "Logging in..." : "Login"}
              </Button>
            </div>
            <div className="mt-4 text-center text-sm">
              Don&apos;t have an account?{" "}
              <Link href="/auth/sign-up" className="underline underline-offset-4">
                Sign up
              </Link>
            </div>
          </form>
          <form onSubmit={handleResend} className="mt-4 flex flex-col gap-2">
            {verificationStatus && (
              <p role="status" className="text-sm text-muted-foreground">
                {verificationStatus}
              </p>
            )}
            {resendError && (
              <p role="alert" className="text-sm text-red-500">
                {resendError}
              </p>
            )}
            <Button
              type="submit"
              variant="outline"
              className="w-full"
              disabled={isLoading || isResending || !email.trim()}
            >
              {isResending ? "Sending verification link..." : "Resend verification email"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
