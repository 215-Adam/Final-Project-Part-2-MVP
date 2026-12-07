import { Outlet } from 'react-router-dom';
import Header from './Header';
import Footer from './Footer';
import NoticeBanner from './NoticeBanner';

function Layout() {
  return (
    <div className="app">
      <Header />
      <main className="main container">
        <NoticeBanner />
        <Outlet />
      </main>
      <Footer />
    </div>
  );
}

export default Layout;
