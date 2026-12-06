import { useNavigate, useParams } from 'react-router-dom';
import { CommunityInitiativesSection } from '../components/CommunityInitiativesSection';

export function InitiativesView() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-extrabold text-stone-900">مبادرات الأحياء</h1>
        <p className="mt-1 text-sm leading-6 text-stone-500">
          اعتماد مستقل، انضمام واعٍ، ومكان لا يُنشر إلا بموافقة صريحة.
        </p>
      </div>
      <CommunityInitiativesSection
        compact={false}
        initialOpenId={id ?? null}
        onDetailClose={() => navigate('/initiatives')}
      />
    </div>
  );
}
