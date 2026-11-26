import Link from "next/link";

export default function NotFound() {
  return (
    <div className="card mx-auto mt-10 max-w-md text-center">
      <h1 className="h1">Not found</h1>
      <p className="sub mt-2 mb-4">That page doesn&apos;t exist, or you don&apos;t have access to it.</p>
      <Link href="/dashboard" className="btn-primary">Back to home</Link>
    </div>
  );
}
