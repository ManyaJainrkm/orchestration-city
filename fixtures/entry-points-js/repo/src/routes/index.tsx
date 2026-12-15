import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({ component: Home });

export function Home() {
  return <Greeting name="you" />;
}

function Greeting({ name }: { name: string }) {
  return <p>{name}</p>;
}

export const Footer = () => <footer />;
