// Puts the services in context for every hook below it.

import type { ReactNode } from "react";
import type { AppServices } from "../Services/AppServices";
import { ServicesContext } from "./ServicesContext";

type Props = { services: AppServices; children: ReactNode };

export default function ServicesProvider({ services, children }: Props) {
  return <ServicesContext.Provider value={services}>{children}</ServicesContext.Provider>;
}
