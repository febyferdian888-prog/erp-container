import Link from "next/link";
import { EmptyState } from "@/components/ui/state";

export default function NotFound() {
  return (
    <EmptyState title="This page does not exist" text="The address was mistyped, or the document has moved. Search with Ctrl K, or start again from home.">
      <Link href="/" className="btn btn-secondary">Back to home</Link>
    </EmptyState>
  );
}
