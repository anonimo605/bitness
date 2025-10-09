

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


const formSchema = z.object({
  nequiAccount: z.string().optional(),
  fullName: z.string().optional(),
  idNumber: z.string().optional(),
  usdtAddressBep20: z.string().optional(),
  usdtAddressTrc20: z.string().optional(),
}).refine(data => {
    if (data.nequiAccount || data.fullName || data.idNumber) {
        return !!data.nequiAccount && !!data.fullName && !!data.idNumber;
    }
    return true;
}, {
    message: "Si llenas un campo de Nequi, debes llenar todos los campos de Nequi.",
    path: ['nequiAccount']
});


const WithdrawalAccountForm = () => {
    const { user, updateUser } = useAuth();
    const { toast } = useToast();
    const [activeTab, setActiveTab] = useState("nequi");

    const form = useForm<z.infer<typeof formSchema>>({
        resolver: zodResolver(formSchema),
        defaultValues: {
            nequiAccount: "",
            fullName: "",
            idNumber: "",
            usdtAddressBep20: "",
            usdtAddressTrc20: "",
        },
    });

    useEffect(() => {
        if (user?.withdrawalInfo) {
            form.reset({
                nequiAccount: user.withdrawalInfo.nequiAccount || "",
                fullName: user.withdrawalInfo.fullName || "",
                idNumber: user.withdrawalInfo.idNumber || "",
                usdtAddressBep20: user.withdrawalInfo.usdtAddressBep20 || "",
                usdtAddressTrc20: user.withdrawalInfo.usdtAddressTrc20 || ""
            });
            if (user.withdrawalInfo.usdtAddressBep20 || user.withdrawalInfo.usdtAddressTrc20) {
                setActiveTab("usdt");
            }
        }
    }, [user, form]);

    const onSubmit = async (values: z.infer<typeof formSchema>) => {
        if (!user) return;
        
        try {
            await updateUser({ withdrawalInfo: values });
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
                    Ingresa y guarda la información de tu cuenta para poder solicitar retiros. Puedes usar Nequi y/o billeteras USDT.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <Form {...form}>
                    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
                            <TabsList className="grid w-full grid-cols-2">
                                <TabsTrigger value="nequi">Nequi</TabsTrigger>
                                <TabsTrigger value="usdt">Billeteras USDT</TabsTrigger>
                            </TabsList>
                            <TabsContent value="nequi" className="space-y-4 pt-4">
                                 <FormField control={form.control} name="nequiAccount" render={({ field }) => (
                                    <FormItem><FormLabel>Número de Cuenta Nequi (Celular)</FormLabel><FormControl><Input type="tel" placeholder="3001234567" {...field} /></FormControl><FormMessage /></FormItem>
                                )} />
                                <FormField control={form.control} name="fullName" render={({ field }) => (
                                    <FormItem><FormLabel>Nombre Completo del Titular</FormLabel><FormControl><Input placeholder="Juan Pérez" {...field} /></FormControl><FormMessage /></FormItem>
                                )} />
                                <FormField control={form.control} name="idNumber" render={({ field }) => (
                                    <FormItem><FormLabel>Número de Cédula del Titular</FormLabel><FormControl><Input placeholder="1234567890" {...field} /></FormControl><FormMessage /></FormItem>
                                )} />
                            </TabsContent>
                             <TabsContent value="usdt" className="space-y-4 pt-4">
                                <FormField control={form.control} name="usdtAddressBep20" render={({ field }) => (
                                    <FormItem><FormLabel>Dirección de Billetera USDT (Red BEP20)</FormLabel><FormControl><Input placeholder="0x..." {...field} /></FormControl><FormMessage /></FormItem>
                                )} />
                                <FormField control={form.control} name="usdtAddressTrc20" render={({ field }) => (
                                    <FormItem><FormLabel>Dirección de Billetera USDT (Red TRC20)</FormLabel><FormControl><Input placeholder="T..." {...field} /></FormControl><FormMessage /></FormItem>
                                )} />
                            </TabsContent>
                        </Tabs>
                        
                        <Button type="submit" className="w-full sm:w-auto" disabled={form.formState.isSubmitting || !user}>
                        <Save className="mr-2 h-4 w-4" />
                        {form.formState.isSubmitting ? "Guardando..." : "Guardar Información"}
                        </Button>
                    </form>
                </Form>
            </CardContent>
        </Card>
    );
};
export default WithdrawalAccountForm;
