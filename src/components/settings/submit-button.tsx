"use client";

import { useFormStatus } from "react-dom";
import { Button, type ButtonProps } from "@/components/ui";

/** Nút gửi của <form action={...}>: khoá và đổi nhãn khi đang gửi. */
export function SubmitButton({ pendingLabel, children, ...props }: ButtonProps & { pendingLabel: string }) {
  const { pending } = useFormStatus();
  return <Button {...props} type="submit" busy={pending}>{pending ? pendingLabel : children}</Button>;
}
