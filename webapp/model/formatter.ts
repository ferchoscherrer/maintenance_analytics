// En model/formatter.ts
import DateFormat from "sap/ui/core/format/DateFormat";

export default {
    formatDate: function(oDate: Date | string) {
        if (!oDate) return "";
        
        // Creamos una instancia del formateador con el patrón deseado
        const oDateFormat = DateFormat.getDateInstance({ pattern: "dd/MM/yyyy" });
        
        // Si viene como string, lo convertimos a objeto Date primero
        const oDateValue = (typeof oDate === "string") ? new Date(oDate) : oDate;
        
        return oDateFormat.format(oDateValue);
    }
};