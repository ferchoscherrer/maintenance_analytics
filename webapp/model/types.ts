export interface WorkOrder {
    Orderid?: string;
    Aufnr?: string;
    OrderType: string;
    UserSt?: string;
    StartDate: string | Date;
    Equipment?: string;
}