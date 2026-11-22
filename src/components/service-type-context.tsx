"use client";

import { createContext, useContext } from "react";

type ServiceType = "automotive";

const ServiceTypeContext = createContext<ServiceType>("automotive");

export function ServiceTypeProvider({
  serviceType: _serviceType,
  children,
}: {
  serviceType?: string;
  children: React.ReactNode;
}) {
  return (
    <ServiceTypeContext.Provider value="automotive">
      {children}
    </ServiceTypeContext.Provider>
  );
}

export function useServiceType(): ServiceType {
  return useContext(ServiceTypeContext);
}
