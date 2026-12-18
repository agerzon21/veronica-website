/**
 * The admin's own icons: thin lines on a 20 pixel square, drawn as one set.
 * The solid Font Awesome glyphs it used to mix looked heavy beside light type.
 */
const line = (d: string, name: string): React.FC<React.SVGProps<SVGSVGElement>> => {
  const LineIcon: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.45} strokeLinecap="round" strokeLinejoin="round" width="1em" height="1em" aria-hidden="true" {...props}>
      <path d={d} />
    </svg>
  );
  LineIcon.displayName = name;
  return LineIcon;
};

export const LineToday = line('M10 6.4a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2ZM10 1.8v1.6M10 16.6v1.6M18.2 10h-1.6M3.4 10H1.8M15.8 4.2l-1.1 1.1M5.3 14.7l-1.1 1.1M15.8 15.8l-1.1-1.1M5.3 5.3 4.2 4.2', 'LineToday');
export const LineMessages = line('M3.2 4.2h13.6a1.4 1.4 0 0 1 1.4 1.4v7.6a1.4 1.4 0 0 1-1.4 1.4H8.6L4.8 17.6v-3H3.2a1.4 1.4 0 0 1-1.4-1.4V5.6a1.4 1.4 0 0 1 1.4-1.4ZM5.8 8h8.4M5.8 11h5.2', 'LineMessages');
export const LineClients = line('M7.6 9.2a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM1.8 16.8c.3-3 2.6-4.9 5.8-4.9s5.5 1.9 5.8 4.9M13.2 3.5a3 3 0 0 1 0 5.4M15.2 12.2c1.8.7 2.8 2.3 3 4.6', 'LineClients');
export const LineCalendar = line('M3.6 3.8h12.8A1.6 1.6 0 0 1 18 5.4v10.8a1.6 1.6 0 0 1-1.6 1.6H3.6A1.6 1.6 0 0 1 2 16.2V5.4a1.6 1.6 0 0 1 1.6-1.6ZM2 8.2h16M6.4 2v3.2M13.6 2v3.2M6.2 11.6h.01M10 11.6h.01M13.8 11.6h.01M6.2 14.6h.01M10 14.6h.01', 'LineCalendar');
export const LineAssistant = line('M9 2.6c.5 4.2 2 5.7 6.2 6.2-4.2.5-5.7 2-6.2 6.2-.5-4.2-2-5.7-6.2-6.2C7 8.300 8.500 6.800 9 2.600ZM15.600 12.600c.2 1.800.9 2.500 2.600 2.700-1.700.2-2.400.9-2.600 2.700-.2-1.800-.9-2.500-2.600-2.700 1.700-.2 2.400-.9 2.600-2.700Z', 'LineAssistant');
export const LineGallery = line('M3.400 3.200h13.200a1.400 1.400 0 0 1 1.400 1.400v10.800a1.400 1.400 0 0 1-1.400 1.400H3.400A1.400 1.400 0 0 1 2 15.400V4.600a1.400 1.400 0 0 1 1.400-1.400ZM2.200 14.200l4.400-4.400 3.400 3.400 2.600-2.600 5.200 5.200M13.400 7.800a1.200 1.200 0 1 0 0-2.400 1.200 1.200 0 0 0 0 2.400Z', 'LineGallery');
export const LineJournal = line('M10 5.200C8.400 4 6 3.400 2.200 3.400v11.800c3.800 0 6.200.6 7.800 1.800 1.600-1.200 4-1.800 7.800-1.800V3.400C14 3.400 11.600 4 10 5.200Zm0 0V17', 'LineJournal');
export const LineReviews = line('m10 2.400 2.300 4.900 5.300.7-3.900 3.700 1 5.300L10 14.400 5.300 17l1-5.300L2.400 8l5.300-.7L10 2.400Z', 'LineReviews');
export const LineWeddings = line('M7.200 17.600a4.900 4.900 0 1 0 0-9.800 4.900 4.900 0 0 0 0 9.800ZM10.300 8.900a4.900 4.900 0 1 1 1.500 8.500M7.200 7.800 5 5l1.400-2.200h3.200L11 5', 'LineWeddings');
export const LineAnalytics = line('M2.400 17.200h15.200M4.800 14V9.600M8.300 14V5.200M11.800 14V8M15.300 14V3', 'LineAnalytics');
export const LineLeads = line('M2.400 11.200 4.600 4a1.200 1.200 0 0 1 1.200-.8h8.400a1.200 1.200 0 0 1 1.200.8l2.200 7.200v4.400a1.200 1.200 0 0 1-1.200 1.200H3.600a1.200 1.200 0 0 1-1.200-1.200v-4.400Zm0 0h4.200l1.200 2.200h4.400l1.200-2.200h4.200', 'LineLeads');
export const LineTax = line('M4.400 2.200h11.200v15.600l-1.900-1.300-1.900 1.300-1.800-1.300-1.800 1.300-1.900-1.300-1.900 1.300V2.200ZM7.200 6.200h5.600M7.200 9.200h5.600M7.200 12.200h3', 'LineTax');
export const LineDrone = line('M8 8h4l1 2-1 2H8l-1-2 1-2ZM8 8 5.200 5.600M12 8l2.800-2.400M8 12l-2.800 2.400M12 12l2.800 2.400M2 5.600h6M12 5.600h6M2 14.400h6M12 14.400h6', 'LineDrone');
export const LinePlug = line('M7 2.200v4M13 2.200v4M4.600 6.200h10.800v2.600a5.400 5.400 0 0 1-10.800 0V6.200ZM10 14.200v3.600', 'LinePlug');
export const LineClock = line('M10 17.800a7.800 7.800 0 1 0 0-15.600 7.800 7.800 0 0 0 0 15.600ZM10 5.600V10l3 1.800', 'LineClock');
export const LineKey = line('M6.800 17.200a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM9.800 10.400l7.200-7.200M14 6.200l2.400 2.400M11.900 8.300l1.500 1.500', 'LineKey');
export const LineBell = line('M5 8.200a5 5 0 0 1 10 0c0 4.400 1.800 5.800 1.800 5.800H3.200S5 12.600 5 8.200ZM8.300 16.600a1.900 1.900 0 0 0 3.400 0', 'LineBell');
export const LineGlobe = line('M10 17.800a7.800 7.800 0 1 0 0-15.600 7.800 7.800 0 0 0 0 15.600ZM2.400 10h15.200M10 2.200c2 2.200 3 4.800 3 7.800s-1 5.600-3 7.800c-2-2.200-3-4.800-3-7.800s1-5.600 3-7.800Z', 'LineGlobe');
export const LineSignOut = line('M8 3H4.200A1.200 1.200 0 0 0 3 4.200v11.600A1.200 1.200 0 0 0 4.200 17H8M13 6.200 16.800 10 13 13.800M16.600 10H7.600', 'LineSignOut');
export const LineMore = line('M3 5.200h14M3 10h14M3 14.800h14', 'LineMore');
export const LinePlus = line('M10 3.600v12.800M3.600 10h12.800', 'LinePlus');
export const LineSearch = line('M8.800 14.600a5.800 5.800 0 1 0 0-11.600 5.800 5.800 0 0 0 0 11.600ZM13 13l4.400 4.400', 'LineSearch');
export const LineArrow = line('M3.400 10h13.200M11.800 5.200 16.600 10l-4.800 4.800', 'LineArrow');
export const LinePen = line('M3 17l.8-3.800L13.600 3.400a1.600 1.600 0 0 1 2.300 0l.7.700a1.600 1.600 0 0 1 0 2.300L6.800 16.200 3 17ZM12 5l3 3', 'LinePen');
export const LineMoney = line('M2 5h16v10H2V5ZM10 12.400a2.400 2.400 0 1 0 0-4.800 2.400 2.400 0 0 0 0 4.800ZM5 10h.01M15 10h.01', 'LineMoney');
export const LinePhotos = line('M6 6h10.600A1.400 1.400 0 0 1 18 7.400v8.200a1.400 1.400 0 0 1-1.400 1.400H6a1.400 1.400 0 0 1-1.400-1.400V7.400A1.400 1.400 0 0 1 6 6ZM2 13V4.400A1.400 1.400 0 0 1 3.400 3H14M4.800 15l3.600-3.600 2.600 2.600 2-2 4.800 4.600', 'LinePhotos');
export const LineCheck = line('M3.600 10.600 8 15 16.400 5.600', 'LineCheck');
export const LinePhone = line('M4.200 2.800h2.600l1.400 3.800-1.800 1.400a10 10 0 0 0 5.600 5.600l1.400-1.800 3.800 1.400v2.600a1.600 1.600 0 0 1-1.700 1.600C8.600 17 3 11.400 2.600 4.500a1.600 1.600 0 0 1 1.600-1.700Z', 'LinePhone');
export const LineMail = line('M3.400 4h13.200A1.400 1.400 0 0 1 18 5.400v9.200a1.400 1.400 0 0 1-1.400 1.400H3.400A1.400 1.400 0 0 1 2 14.600V5.400A1.400 1.400 0 0 1 3.400 4ZM2.400 5l7.600 6 7.600-6', 'LineMail');
export const LinePin = line('M10 18s6-5.200 6-9.800a6 6 0 0 0-12 0C4 12.800 10 18 10 18ZM10 10.400a2.200 2.200 0 1 0 0-4.400 2.200 2.200 0 0 0 0 4.400Z', 'LinePin');
export const LineEye = line('M1.800 10S4.800 4.600 10 4.600 18.200 10 18.200 10 15.200 15.400 10 15.400 1.800 10 1.800 10ZM10 12.400a2.400 2.400 0 1 0 0-4.800 2.400 2.400 0 0 0 0 4.800Z', 'LineEye');
export const LineUser = line('M10 9.800a3.600 3.600 0 1 0 0-7.200 3.600 3.600 0 0 0 0 7.200ZM3.200 17.400c.4-3.200 3-5 6.800-5s6.400 1.800 6.800 5', 'LineUser');
export const LineGear = line('M3 5.600h8.400M15.400 5.600H17M3 14.400h1.600M8.600 14.400H17M13.400 7.600a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM6.600 16.400a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z', 'LineGear');
export const LineRefresh = line('M16.600 8A7 7 0 0 0 4 6.200L2.800 7.800M2.800 3.800v4h4M3.400 12A7 7 0 0 0 16 13.800l1.200-1.600M17.200 16.200v-4h-4', 'LineRefresh');
export const LineTrash = line('M3.400 5.400h13.200M8 5.400V3.200h4v2.200M5 5.400l.8 11.400h8.400L15 5.400M8.400 8.600v5M11.600 8.600v5', 'LineTrash');
export const LineOut = line('M11.400 3h5.600v5.600M16.600 3.400 9.600 10.400M14.600 11.600v4a1.200 1.200 0 0 1-1.200 1.200h-9a1.200 1.200 0 0 1-1.200-1.200v-9a1.200 1.200 0 0 1 1.200-1.200h4', 'LineOut');
export const LineDownload = line('M10 3v9.600M5.800 8.600 10 12.800l4.200-4.200M3.400 16.600h13.200', 'LineDownload');
export const LineUserPlus = line('M7.800 9.600a3.300 3.300 0 1 0 0-6.600 3.300 3.300 0 0 0 0 6.600ZM1.800 17c.3-3 2.600-4.800 6-4.800s5.700 1.800 6 4.800M15.600 5.600v5M13.100 8.100h5', 'LineUserPlus');
export const LineFolder = line('M2 15.200V4.800a1.200 1.200 0 0 1 1.200-1.200h4.200l1.800 2.200h7.600A1.200 1.200 0 0 1 18 7v8.200a1.200 1.200 0 0 1-1.200 1.200H3.200A1.200 1.200 0 0 1 2 15.200Z', 'LineFolder');
export const LineSelect = line('M4 3h12a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM6.600 10.200 9 12.600l4.600-5.200', 'LineSelect');
