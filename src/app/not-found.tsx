import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-app max-w-md flex-col justify-center gap-4 px-4 py-10">
      <h1 className="font-heading text-3xl font-semibold tracking-tight">Такой страницы нет</h1>
      <p className="text-muted-foreground">Возможно, ссылка устарела или в адресе опечатка.</p>
      <Link href="/" className={cn(buttonVariants({ size: "lg" }), "h-11 w-fit")}>
        На главную
      </Link>
    </main>
  );
}
