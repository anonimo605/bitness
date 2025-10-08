

"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import type { WithdrawalInfo } from "@/lib/types";

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Save } from "lucide-react";
import { useEffect, useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const nequiSchema = z.object({
  nequiAccount: z.string().length(10, "El número de Nequi debe tener 10 dígitos."),
  fullName: z.string().min(3, "El nombre completo es requerido."),
  idNumber: z.string().min(5, "El número de cédula es requerido."),
});

const usdtSchema = z.object({
    usdtAddress: z.string().min(10, "La dirección de billetera USDT es requerida."),
});

const formSchema = z.union([
    nequiSchema.extend({ method: z.literal('nequi') }),
    usdtSchema.extend({ method: z.literal('usdt') })
]);


const WithdrawalAccountForm = () => {
    const { user, updateUser } = useAuth();
    const { toast } = useToast();
    const [activeTab, setActiveTab] = useState("nequi");

    const form = useForm({
        resolver: zodResolver(activeTab === 'nequi' ? nequiSchema : usdtSchema),
        defaultValues: {
            nequiAccount: "",
            fullName: "",
            idNumber: "",
            usdtAddress: "",
        },
    });

    useEffect(() => {
        if (user?.withdrawalInfo) {
            form.reset({
                nequiAccount: user.withdrawalInfo.nequiAccount || "",
                fullName: user.withdrawalInfo.fullName || "",
                idNumber: user.withdrawalInfo.idNumber || "",
                usdtAddress: user.withdrawalInfo.usdtAddress || ""
            });
            if (user.withdrawalInfo.usdtAddress) {
                setActiveTab("usdt");
            }
        }
    }, [user, form]);

    const onSubmit = async (values: any) => {
        if (!user) return;
        
        try {
            const currentInfo = user.withdrawalInfo || {};
            const dataToUpdate: WithdrawalInfo = {
                ...currentInfo,
                ...values,
            };
            await updateUser({ withdrawalInfo: dataToUpdate });
            toast({ title: "¡Cuenta guardada!", description: "Tu información de retiro ha sido actualizada." });
        } catch(error) {
             toast({ variant: "destructive", title: "Error", description: "No se pudo guardar tu información." });
             console.error(error);
        }
    };

    return (
        <Card>
            <CardHeader>
                <CardTitle>Datos para Retiros</CardTitle>
                <CardDescription>
                    Ingresa y guarda la información de tu cuenta para poder solicitar retiros.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
                    <TabsList className="grid w-full grid-cols-2">
                        <TabsTrigger value="nequi">Nequi</TabsTrigger>
                        <TabsTrigger value="usdt">USDT</TabsTrigger>
                    </TabsList>
                    <TabsContent value="nequi">
                        <Form {...form}>
                            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6 mt-4">
                                <FormField control={form.control} name="nequiAccount" render={({ field }) => (
                                    <FormItem><FormLabel>Número de Cuenta Nequi (Celular)</FormLabel><FormControl><Input type="tel" placeholder="3001234567" {...field} /></FormControl><FormMessage /></FormItem>
                                )} />
                                <FormField control={form.control} name="fullName" render={({ field }) => (
                                    <FormItem><FormLabel>Nombre Completo del Titular</FormLabel><FormControl><Input placeholder="Juan Pérez" {...field} /></FormControl><FormMessage /></FormItem>
                                )} />
                                <FormField control={form.control} name="idNumber" render={({ field }) => (
                                    <FormItem><FormLabel>Número de Cédula del Titular</FormLabel><FormControl><Input placeholder="1234567890" {...field} /></FormControl><FormMessage /></FormItem>
                                )} />
                                
                                <Button type="submit" className="w-full sm:w-auto" disabled={form.formState.isSubmitting || !user}>
                                <Save className="mr-2 h-4 w-4" />
                                {form.formState.isSubmitting ? "Guardando..." : "Guardar Información"}
                                </Button>
                            </form>
                        </Form>
                    </TabsContent>
                    <TabsContent value="usdt">
                        <Form {...form}>
                             <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6 mt-4">
                                <FormField control={form.control} name="usdtAddress" render={({ field }) => (
                                    <FormItem><FormLabel>Dirección de Billetera USDT (Red TRC20)</FormLabel><FormControl><Input placeholder="T..." {...field} /></FormControl><FormMessage /></FormItem>
                                )} />
                                <Button type="submit" className="w-full sm:w-auto" disabled={form.formState.isSubmitting || !user}>
                                <Save className="mr-2 h-4 w-4" />
                                {form.formState.isSubmitting ? "Guardando..." : "Guardar Información"}
                                </Button>
                            </form>
                        </Form>
                    </TabsContent>
                </Tabs>
            </CardContent>
        </Card>
    );
};
export default WithdrawalAccountForm;
